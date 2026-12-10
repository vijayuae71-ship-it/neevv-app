/**
 * neevv MCP server (stdio, JSON-RPC 2.0, one message per line).
 *
 * Tools:
 *   generate_layouts  plan a home from a plot and a brief; returns the layout options
 *   export_ifc        the chosen layout as an IFC4 file (text)
 *
 * No SDK dependency: the protocol subset used here is initialize, tools/list and tools/call.
 * Run it with:  node server.js   (after compiling; see scripts/mcp-check.sh)
 */
import { generateLayouts, MAX_BEDROOMS } from '../utils/layoutGenerator';
import { layoutToIfc } from '../utils/ifcExport';
import type { Facing, Layout, ProjectRequirements } from '../types';

const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: 'neevv', version: '0.1.0' };
const FACINGS: Facing[] = ['North', 'South', 'East', 'West'];
const PARKING = ['None', 'Open', 'Stilt'] as const;
const MASTER_BATH = ['attached', 'separate'] as const;

export interface PlanArgs {
  plotWidthFt: number;
  plotDepthFt: number;
  facing: Facing;
  bedrooms: number;
  masterBath?: 'attached' | 'separate';
  parking?: 'None' | 'Open' | 'Stilt';
  city?: string;
  state?: string;
}

export class ToolError extends Error {}

function num(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    throw new ToolError(`${name} must be a number from ${min} to ${max}`);
  }
  return v;
}

/** Checks the arguments and builds the planner's requirements. Throws ToolError on bad input. */
export function parsePlanArgs(a: Record<string, unknown>): PlanArgs {
  const facing = a.facing as Facing;
  if (!FACINGS.includes(facing)) throw new ToolError(`facing must be one of ${FACINGS.join(', ')}`);
  const masterBath = a.masterBath === undefined ? 'attached' : a.masterBath;
  if (!(MASTER_BATH as readonly string[]).includes(masterBath as string)) throw new ToolError('masterBath must be attached or separate');
  const parking = a.parking === undefined ? 'None' : a.parking;
  if (!(PARKING as readonly string[]).includes(parking as string)) throw new ToolError(`parking must be one of ${PARKING.join(', ')}`);
  return {
    plotWidthFt: num(a.plotWidthFt, 'plotWidthFt', 20, 200),
    plotDepthFt: num(a.plotDepthFt, 'plotDepthFt', 20, 200),
    facing,
    bedrooms: num(a.bedrooms, 'bedrooms', 1, MAX_BEDROOMS),
    masterBath: masterBath as 'attached' | 'separate',
    parking: parking as 'None' | 'Open' | 'Stilt',
    city: typeof a.city === 'string' ? a.city : 'Bangalore',
    state: typeof a.state === 'string' ? a.state : 'Karnataka',
  };
}

export function requirementsFor(p: PlanArgs): ProjectRequirements {
  return {
    city: p.city ?? 'Bangalore',
    state: p.state ?? 'Karnataka',
    plotWidthFt: p.plotWidthFt,
    plotDepthFt: p.plotDepthFt,
    facing: p.facing,
    vastuCompliance: false,
    parkingType: p.parking ?? 'None',
    budget: 'standard',
    architecturalStyle: 'contemporary_indian',
    floors: [],
    bedroomsTotal: p.bedrooms,
    masterBath: p.masterBath ?? 'attached',
    wantsStudy: false,
    wantsPuja: false,
    floorsPreference: 'auto',
    country: 'IN',
  };
}

function summary(l: Layout, index: number) {
  return {
    index,
    name: l.name,
    floors: l.floors.length,
    rooms: l.floors.reduce((n, f) => n + f.rooms.length, 0),
    builtUpSqFt: Math.round(l.builtUpAreaSqFt),
    vastuScore: l.vastuScore,
    nbcCompliant: l.nbcCompliant,
  };
}

const TOOLS = [
  {
    name: 'generate_layouts',
    description: 'Plan a home for a plot and brief. Returns the layout options (index, name, floors, rooms, built-up area, Vastu score).',
    inputSchema: {
      type: 'object',
      properties: {
        plotWidthFt: { type: 'number', minimum: 20, maximum: 200 },
        plotDepthFt: { type: 'number', minimum: 20, maximum: 200 },
        facing: { type: 'string', enum: FACINGS },
        bedrooms: { type: 'integer', minimum: 1, maximum: MAX_BEDROOMS },
        masterBath: { type: 'string', enum: [...MASTER_BATH] },
        parking: { type: 'string', enum: [...PARKING] },
      },
      required: ['plotWidthFt', 'plotDepthFt', 'facing', 'bedrooms'],
    },
  },
  {
    name: 'export_ifc',
    description: 'Plan a home as generate_layouts does, then return one layout (default: the first, recommended option) as an IFC4 file.',
    inputSchema: {
      type: 'object',
      properties: {
        plotWidthFt: { type: 'number', minimum: 20, maximum: 200 },
        plotDepthFt: { type: 'number', minimum: 20, maximum: 200 },
        facing: { type: 'string', enum: FACINGS },
        bedrooms: { type: 'integer', minimum: 1, maximum: MAX_BEDROOMS },
        masterBath: { type: 'string', enum: [...MASTER_BATH] },
        parking: { type: 'string', enum: [...PARKING] },
        layoutIndex: { type: 'integer', minimum: 0 },
      },
      required: ['plotWidthFt', 'plotDepthFt', 'facing', 'bedrooms'],
    },
  },
];

/** Runs one tool. Returns the result object; throws ToolError for bad input. */
export function callTool(name: string, args: Record<string, unknown>): unknown {
  if (name === 'generate_layouts') {
    const p = parsePlanArgs(args);
    const layouts = generateLayouts(requirementsFor(p));
    return { layouts: layouts.map(summary) };
  }
  if (name === 'export_ifc') {
    const p = parsePlanArgs(args);
    const layouts = generateLayouts(requirementsFor(p));
    if (layouts.length === 0) throw new ToolError('no layout fits this plot and brief');
    const index = args.layoutIndex === undefined ? 0 : num(args.layoutIndex, 'layoutIndex', 0, layouts.length - 1);
    const layout = layouts[index];
    const { ifc, stats } = layoutToIfc(layout, { name: layout.name });
    return { layout: summary(layout, index), stats, ifc };
  }
  throw new ToolError(`unknown tool ${name}`);
}

type Json = Record<string, unknown>;

/** Handles one JSON-RPC message. Returns the reply, or null for notifications. */
export function handleMessage(msg: Json): Json | null {
  const id = msg.id ?? null;
  const method = msg.method as string | undefined;
  const isNotification = msg.id === undefined;
  const ok = (result: unknown): Json => ({ jsonrpc: '2.0', id, result });
  const err = (code: number, message: string): Json => ({ jsonrpc: '2.0', id, error: { code, message } });

  if (!method) return isNotification ? null : err(-32600, 'invalid request');
  if (method === 'initialize') {
    return ok({ protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO });
  }
  if (method.startsWith('notifications/')) return null;
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    const params = (msg.params ?? {}) as { name?: string; arguments?: Json };
    try {
      const result = callTool(String(params.name), params.arguments ?? {});
      return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: false });
    } catch (e) {
      const text = e instanceof ToolError ? e.message : `internal error: ${(e as Error).message}`;
      return ok({ content: [{ type: 'text', text }], isError: true });
    }
  }
  return err(-32601, `method not found: ${method}`);
}

/** Reads newline-delimited JSON from `input` and writes replies to `output`. */
export function serve(input: NodeJS.ReadableStream, output: { write(s: string): unknown }): void {
  let buf = '';
  input.setEncoding?.('utf8');
  input.on('data', (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      let reply: Json | null;
      try {
        reply = handleMessage(JSON.parse(line) as Json);
      } catch {
        reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } };
      }
      if (reply) output.write(JSON.stringify(reply) + '\n');
    }
  });
}
