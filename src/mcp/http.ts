import { createServer, type IncomingMessage, type ServerResponse } from 'http';
import { handleMessage } from './neevvMcp';
import { matchKey } from './auth';
import { KeyRateLimiter } from './rateLimit';

const MAX_BODY_BYTES = 64 * 1024;

function send(res: ServerResponse, status: number, body?: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

/**
 * Reads the request body up to MAX_BODY_BYTES. Over the limit, it keeps reading and discarding the
 * rest, so the client gets a clean 413 instead of a dropped connection.
 */
function readBody(req: IncomingMessage): Promise<{ tooLarge: boolean; text: string }> {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) { tooLarge = true; chunks.length = 0; return; }
      if (!tooLarge) chunks.push(c);
    });
    req.on('end', () => resolve({ tooLarge, text: Buffer.concat(chunks).toString('utf8') }));
    req.on('error', reject);
  });
}

/** HTTP front end: POST /mcp with one JSON-RPC message, GET /healthz without auth. */
export function createMcpHttpServer(hashes: string[], limiter: KeyRateLimiter = new KeyRateLimiter(60)) {
  return createServer(async (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });
    if (path !== '/mcp') return send(res, 404, { error: 'not found' });
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    const key = matchKey(req.headers.authorization, hashes);
    if (key === null) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return send(res, 401, { error: 'unauthorized' });
    }
    const wait = limiter.check(key);
    if (wait !== null) {
      res.setHeader('Retry-After', String(wait));
      return send(res, 429, { error: 'rate limit reached for this key', retryAfterSeconds: wait });
    }
    let body: { tooLarge: boolean; text: string };
    try {
      body = await readBody(req);
    } catch {
      return send(res, 400, { error: 'could not read the request body' });
    }
    if (body.tooLarge) {
      res.setHeader('Connection', 'close');
      return send(res, 413, { error: `request body larger than ${MAX_BODY_BYTES} bytes` });
    }
    const raw = body.text;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
    }
    const reply = handleMessage(msg);
    if (reply === null) return send(res, 202);
    return send(res, 200, reply);
  });
}
