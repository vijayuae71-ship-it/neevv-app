import { createHash, timingSafeEqual } from 'crypto';

/**
 * API keys for the hosted server. The server stores only SHA-256 hashes of the keys, in the
 * NEEVV_MCP_KEY_HASHES environment variable (comma-separated hex). A client sends its key as
 * `Authorization: Bearer <key>`; the server hashes it and compares with timingSafeEqual.
 *
 * To make a key: node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" <key>
 */
export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

export function loadKeyHashes(raw: string | undefined): string[] {
  const hashes = (raw ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  for (const h of hashes) {
    if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('NEEVV_MCP_KEY_HASHES must be SHA-256 hex digests, comma-separated');
  }
  return hashes;
}

export function isAuthorized(authorization: string | undefined, hashes: string[]): boolean {
  if (!authorization || hashes.length === 0) return false;
  const m = /^Bearer\s+(\S+)$/.exec(authorization.trim());
  if (!m) return false;
  const candidate = Buffer.from(hashKey(m[1]), 'hex');
  let ok = false;
  for (const h of hashes) {
    // compare every entry, so the time does not show which one matched
    if (timingSafeEqual(candidate, Buffer.from(h, 'hex'))) ok = true;
  }
  return ok;
}
