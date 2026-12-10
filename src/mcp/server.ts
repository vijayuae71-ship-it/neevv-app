import { serve } from './neevvMcp';
import { createMcpHttpServer } from './http';
import { loadKeyHashes } from './auth';
import { KeyRateLimiter } from './rateLimit';

// PORT set (Cloud Run sets it): serve HTTP with API-key checks. Otherwise: stdio, for a local client.
if (process.env.PORT) {
  const hashes = loadKeyHashes(process.env.NEEVV_MCP_KEY_HASHES);
  if (hashes.length === 0) {
    console.error('refusing to start: NEEVV_MCP_KEY_HASHES is empty');
    process.exit(1);
  }
  const perMinute = Number(process.env.NEEVV_MCP_RATE_PER_MIN ?? 60);
  if (!Number.isInteger(perMinute) || perMinute < 1) {
    console.error('NEEVV_MCP_RATE_PER_MIN must be a whole number of at least 1');
    process.exit(1);
  }
  createMcpHttpServer(hashes, new KeyRateLimiter(perMinute)).listen(Number(process.env.PORT), () => {
    console.error(`neevv MCP listening on ${process.env.PORT}`);
  });
} else {
  serve(process.stdin, process.stdout);
}
