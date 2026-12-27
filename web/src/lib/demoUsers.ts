import type { UserContext } from '../../../shared/flag-types.js';

const USER_COUNT = 400;
const COUNTRIES = ['IN', 'US', 'DE', 'BR', 'GB'];
const PLANS = ['free', 'pro', 'enterprise'];

function createDemoUsers(): UserContext[] {
    const users: UserContext[] = [];
    for (let i = 1; i <= USER_COUNT; i++) {
        const key = `user-${String(i).padStart(3, '0')}`;
        const domain = i % 8 === 0 ? 'acme.test' : 'example.com';
        users.push({
            key,
            attributes: {
                email: `${key}@${domain}`,
                country: COUNTRIES[i % COUNTRIES.length] ?? 'IN',
                plan: PLANS[i % PLANS.length] ?? 'free',
                age: 18 + ((i * 7) % 50),
            },
        });
    }
    return users;
}

export const demoUsers = createDemoUsers();
