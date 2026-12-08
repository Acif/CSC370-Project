import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
    const salt = randomBytes(16);
    const hash = await derive(password, salt, 64, options);
    return `scrypt-v1:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password, encoded) {
    const parts = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(encoded ?? '');
    // Do the same amount of work for unknown users and legacy demo accounts.
    const salt = parts ? Buffer.from(parts[1], 'hex') : Buffer.alloc(16);
    const actual = await derive(password, salt, 64, options);
    return parts !== null && timingSafeEqual(actual, Buffer.from(parts[2], 'hex'));
}
