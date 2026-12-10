#!/usr/bin/env bash
# Compiles the neevv MCP server and runs a short JSON-RPC session over stdio.
# Needs the project's node_modules (for TypeScript). Writes into a temporary folder.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp -d)"
"$ROOT/node_modules/.bin/tsc" --outDir "$OUT" --module commonjs --target es2019 \
  --skipLibCheck --esModuleInterop --moduleResolution node "$ROOT/src/mcp/server.ts"
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"generate_layouts","arguments":{"plotWidthFt":40,"plotDepthFt":60,"facing":"East","bedrooms":3}}}' \
  '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"export_ifc","arguments":{"plotWidthFt":40,"plotDepthFt":60,"facing":"East","bedrooms":3}}}' \
  | node "$OUT/mcp/server.js" > "$OUT/replies.jsonl"
echo "replies: $(wc -l < "$OUT/replies.jsonl")  (expected 4)"
grep -q '"tools"' "$OUT/replies.jsonl" && grep -q 'IFC4\|ISO-10303' "$OUT/replies.jsonl" && echo "mcp-check: ok"
