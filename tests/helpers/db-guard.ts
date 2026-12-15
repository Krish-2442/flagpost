const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// Tests truncate every table, so refuse anything that is not a local *_test database.
export function assertLocalTestDatabase(databaseUrl: string | undefined): string {
    if (databaseUrl === undefined || databaseUrl.length === 0) {
        throw new Error('Refusing to touch the database: DATABASE_URL is not set');
    }

    let url: URL;
    try {
        url = new URL(databaseUrl);
    } catch {
        throw new Error('Refusing to touch the database: DATABASE_URL is not a valid URL');
    }

    if (!LOCAL_HOSTS.has(url.hostname)) {
        throw new Error(`Refusing to touch non-local database host "${url.hostname}"`);
    }

    const databaseName = url.pathname.slice(1);
    if (!databaseName.endsWith('_test')) {
        throw new Error(`Refusing to touch database "${databaseName}": name must end with _test`);
    }

    return databaseUrl;
}
