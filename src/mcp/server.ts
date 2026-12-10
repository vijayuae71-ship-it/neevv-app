import { serve } from './neevvMcp';
import { createMcpHttpServer } from './http';
import { loadKeyHashes } from './auth';

// PORT set (Cloud Run sets it): serve HTTP with API-key checks. Otherwise: stdio, for a local client.
if (process.env.PORT) {
  const hashes = loadKeyHashes(process.env.NEEVV_MCP_KEY_HASHES);
  if (hashes.length === 0) {
    console.error('refusing to start: NEEVV_MCP_KEY_HASHES is empty');
    process.exit(1);
  }
  createMcpHttpServer(hashes).listen(Number(process.env.PORT), () => {
    console.error(`neevv MCP listening on ${process.env.PORT}`);
  });
} else {
  serve(process.stdin, process.stdout);
}
