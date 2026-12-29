import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export function hash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function matches(password, stored) {
  const a = Buffer.from(hash(password, stored.split(':')[0])), b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}
