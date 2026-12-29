# Flagpost

Feature flags with deterministic percentage rollouts, live push over Server-Sent Events, a reason
for every decision, and one-click rollback from an audit log.

- App: https://flagpost-pi.vercel.app
- API: https://flagpost-api.onrender.com ([health](https://flagpost-api.onrender.com/health))

The API runs on a free Render instance that sleeps after 15 minutes without traffic. The first visit
after that can take up to a minute; the page shows a wake-up banner and retries on its own.

## Try the live demo

1. Open the app and select **Try live demo**. No account is needed. Demo workspaces older than
   24 hours are deleted when the next demo starts.
2. Open `new-checkout`. The grid shows 400 simulated users, all off at 0%.
3. Move **Rollout** to 25%. The grid previews the change before you save it.
4. Select **Save changes**, then select any user to see the reason and bucket behind the result.

Worth trying next: raise the percentage again (users already on stay on), restore an older version
from **History**, or use the **Kill switch**. To see a conflict, duplicate the tab, open the same
flag in both, change something in each, then save both: the second save is rejected and nothing is
overwritten.

## How it works

```
 React SPA (Vercel)  --- REST with Bearer JWT, ETag / If-Match --->  Express API (Render)
        ^                                                                  |
        +---------------- SSE: "config version is now N" ------------------+---> PostgreSQL (Neon)
                                                                           |
 Your Node service (server SDK)  --- SERVER key: full rules, SSE, poll ----+
 Your web app                    --- CLIENT key: decisions only -----------+
```

- **Bucketing.** `SHA-256(flagKey + ":" + userKey)`, first 32 bits modulo 10,000. A user is in the
  rollout when the bucket is below the rollout value, so raising the percentage only adds users. The
  same TypeScript code in `shared/` runs in the API, the browser and the SDK.
- **Evaluation order.** Flag off, then the first matching rule, then the percentage rollout. Every
  result is `{ enabled, reason, matchedRuleId?, bucket }`. A missing or wrongly typed attribute
  never matches.
- **Concurrent edits.** A write locks the config row, compares `If-Match` with the stored version and
  returns 412 if it is stale. The config change and its audit event commit in one transaction. The
  kill switch skips the version check, because turning a flag off should not fail.
- **Live updates.** After a commit, the API sends the new version number to open streams. Clients
  then refetch with `If-None-Match` and get 304 when nothing changed. A missed event is harmless
  because each event carries the latest version, not a diff.
- **SDK keys.** Only a prefix and a SHA-256 hash are stored, and the comparison is constant time.
  CLIENT keys can evaluate one user at a time and never receive rules.
- **Auth.** Passwords are hashed with scrypt. The dashboard uses a 12 hour JWT in the
  `Authorization` header, with no cookies. Roles are ADMIN, EDITOR and VIEWER. Browser stream
  connections use a single-use ticket that expires after 60 seconds.

## Database

Seven tables: `workspaces`, `users`, `environments`, `flags`, `flag_configs`, `sdk_keys` and
`audit_events`.

- `flag_configs` is keyed by `(flag_id, environment_id)` and carries the `version` used for
  `If-Match`.
- `environments.config_version` rises with every write in that environment and is the ETag of the
  full config, so a 304 never loads the flags. For an SDK it takes two indexed lookups, the key by
  prefix and the version by primary key, plus a `last_used_at` write at most once a minute.
- `audit_events` stores the `before` and `after` snapshots. History is keyset paginated on
  `(flag_id, environment_id, id DESC)`.
- 11 CHECK constraints are added by hand in the migration, including the rollout range, key formats,
  lowercase email and the shape of each audit action.

## Stack

TypeScript throughout. Node 24, Express 5, PostgreSQL 17, Prisma 7, Zod, Pino, React 19, Vite,
Tailwind CSS 4, TanStack Query, Vitest and Supertest.

```
src/      API: modules (controller, service, routes, validation), middleware, lib
shared/   hashing, bucketing and evaluation, with no dependencies
sdk/      Node server SDK
web/      React dashboard
prisma/   schema and migration
tests/    shared logic, database constraints, API, SDK, web helpers
```

## Server SDK

`sdk/server-sdk.ts` keeps the config in memory and evaluates locally. It listens on the stream, polls
every 30 seconds as a fallback, and keeps the last known config if the API is unreachable.

```ts
import { FlagpostClient } from './sdk/server-sdk.js';

const client = new FlagpostClient({
    baseUrl: 'https://flagpost-api.onrender.com',
    sdkKey: process.env.FLAGPOST_SERVER_KEY ?? '',
});
await client.start();

const useNewCheckout = client.isEnabled('new-checkout', {
    key: 'user-42',
    attributes: { email: 'sam@acme.test', plan: 'pro' },
});
```

## Run locally

Needs Node 24 and Docker.

```bash
npm ci
npm --prefix web ci
cp .env.example .env      # then set JWT_SECRET to at least 32 random characters
npm run db:up             # PostgreSQL on port 5433
npm run db:generate
npm run db:deploy
npm run dev               # API on http://localhost:4001
npm --prefix web run dev  # in a second terminal: http://localhost:5174
```

Tests use a separate `flagpost_test` database in the same container.

```bash
npm test
npm run typecheck
npm run lint
```

## Known limitations and trade-offs

- **One API instance.** Open streams and stream tickets live in memory. Running more than one
  instance would need a shared broadcast, for example PostgreSQL `LISTEN/NOTIFY`.
- **Rate limits are in memory.** They reset on every restart or sleep. The proxy hop count is set for
  Render, so another host needs a different `trust proxy` value.
- **JWTs are stateless for 12 hours.** There is no server-side logout or token revocation.
- **Registration reveals whether an email is taken.** Login does not. Hiding it at sign-up would need
  email verification, and the free host blocks SMTP.
- **No password reset or email invites**, for the same reason. Admins add members through
  `POST /api/members`, which has no screen in the dashboard.
- **Revoking a SERVER key does not close its open stream.** The stream carries only version numbers,
  and every later config request is rejected.
- **Send `If-Match` as `"N"`.** The hosting proxy marks the ETag weak (`W/"N"`) for clients that do
  not accept compression, and writes reject weak tags. Build the header from the `version` field.
