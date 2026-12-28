import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const PARAMS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** @param {string} password @param {Buffer} salt @returns {Promise<Buffer>} */
const derive = (password, salt) => new Promise((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 64, PARAMS, (err, key) => (err ? reject(err) : resolve(key))));

/** @param {string} password */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

/** @param {string} password @param {string} stored */
export async function verifyPassword(password, stored) {
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash, 'base64');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), expected);
}
