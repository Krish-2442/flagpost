# Flagpost

Feature flags you can check user by user: roll out by percentage, see why each user is in or out,
and undo any change.

[![Live demo](https://img.shields.io/badge/Live_demo-open-2f5bd7?style=for-the-badge)](https://flagpost-pi.vercel.app)
[![API health](https://img.shields.io/badge/API_health-check-30363d?style=for-the-badge)](https://flagpost-api.onrender.com/health)

The API runs on Render's free tier and sleeps after 15 minutes without traffic, so the first visit
can take up to a minute. The app shows a wake-up banner and retries on its own.

`TypeScript · Node.js · Express · PostgreSQL · Prisma · React`

![The new-checkout flag at a 25% rollout, with a grid of 400 users and the explanation for one of them](docs/images/demo-rollout.png)

_A 25% rollout across 400 simulated users. Select any user to see the reason and bucket._

![A live API test of one user, a cURL command and the flag's version history with restore buttons](docs/images/demo-history.png)

_A real API call for one user, and a history in which any earlier version can be restored._

## Try it in 30 seconds

1. Open the [live demo](https://flagpost-pi.vercel.app) and select **Try live demo**. No account is
   needed.
2. Open `new-checkout` and move **Rollout** to 25%. The grid previews who gets it before you save.
3. Select **Save changes**, then select any user to see why they are in or out.
4. Break something safely: use the **Kill switch**, **Restore** a version from History, or duplicate
   the tab and save a change in both to see the second save rejected.

## Engineering highlights

- **Targeted rules, explainable decisions.** Rules run in priority order and the first match wins.
  Every evaluation returns the decision, the reason and the user's bucket.
- **Deterministic percentage rollouts.** SHA-256 of `flagKey:userKey` across 10,000 buckets keeps
  assignments stable, so raising a rollout only adds users.
- **Conflict-safe edits and a kill switch.** Updates check `If-Match` inside a `SELECT ... FOR UPDATE`
  transaction and return `412` on a stale edit. The kill switch skips that check and turns a flag off
  immediately.
- **Audit log and rollback.** Flag creation records the initial state in PostgreSQL. Updates, kills
  and restores store before and after snapshots. A rollback validates the old snapshot and appends
  a `ROLLBACK` event without rewriting history.
- **Separate delivery for servers and browsers.** Server keys stream version updates over SSE and
  fetch config with `ETag` / `304 Not Modified`. Browser keys evaluate one user at a time and never
  receive targeting rules.

PostgreSQL `CHECK` constraints also enforce data invariants at the database level.

## Architecture

```mermaid
flowchart LR
    dashboard["Dashboard SPA"] -->|"REST"| api["Flagpost API"]
    server["Node server SDK"] -->|"SSE and config fetch"| api
    browser["Browser client"] -->|"evaluate one user"| api
    api --> db[("PostgreSQL")]
```

## Connect an app

**Node server SDK** (server key). It evaluates locally from an in-memory copy of the config. It is
not on npm: it lives in `sdk/` and `shared/` in this repository.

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

client.close(); // on shutdown
```

**cURL** (client key). In the live demo's `development` environment, the command under
**Connect your app** has your key already filled in.

```bash
curl 'https://flagpost-api.onrender.com/sdk/v1/evaluate' \
  -H "Authorization: Bearer $FLAGPOST_CLIENT_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"context":{"key":"user-42","attributes":{"plan":"pro"}},"flagKeys":["new-checkout"]}'
```

## Run locally

<details>
<summary>Run locally (Node 24 + Docker)</summary>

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

</details>
