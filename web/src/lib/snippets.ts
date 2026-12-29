import type { UserContext } from '../../../shared/flag-types.js';

const CLIENT_KEY_PREFIX = 'fp_cli_';

interface SnippetInput {
    apiUrl: string;
    flagKey: string;
    user: UserContext;
}

// Inside single quotes a shell only treats the single quote itself as special.
function shellQuote(text: string): string {
    return `'${text.replaceAll("'", `'\\''`)}'`;
}

export function buildCurlSnippet({ apiUrl, flagKey, user }: SnippetInput, clientKey: string) {
    // A server key pasted into the tester must never end up in a command meant for sharing.
    const key = clientKey.startsWith(CLIENT_KEY_PREFIX) ? clientKey : '<YOUR_CLIENT_KEY>';
    const body = JSON.stringify({ context: user, flagKeys: [flagKey] });

    return [
        `curl ${shellQuote(`${apiUrl}/sdk/v1/evaluate`)} \\`,
        `  -H ${shellQuote(`Authorization: Bearer ${key}`)} \\`,
        `  -H 'Content-Type: application/json' \\`,
        `  -d ${shellQuote(body)}`,
    ].join('\n');
}

export function buildNodeSnippet({ apiUrl, flagKey, user }: SnippetInput) {
    return [
        `import { FlagpostClient } from './sdk/server-sdk.js';`,
        ``,
        `const client = new FlagpostClient({ baseUrl: '${apiUrl}', sdkKey: '<YOUR_SERVER_KEY>' });`,
        `await client.start();`,
        ``,
        `const enabled = client.isEnabled('${flagKey}', ${JSON.stringify(user)});`,
        `console.log(enabled);`,
        `client.close();`,
    ].join('\n');
}
