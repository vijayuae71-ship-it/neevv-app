import type { Layout, LayoutOpening, Room, FloorLayout } from '../types';

/**
 * IFC4 (STEP, ISO-10303-21) export of a locked layout: project, site, building, one storey per floor,
 * spaces for the rooms, a slab per floor, walls on the room edges, and doors and windows with their openings.
 *
 * Coordinates: rooms are in metres (x to the right, y away from the road), openings in millimetres.
 * Geometry is metres in the file. Each storey sits at its elevation; everything else is placed in its storey.
 *
 * Limits of this first version (checked in the export tests): walls are the room edges, so two rooms whose
 * shared edges only partly overlap give overlapping walls; there are no ceilings, roofs, stairs or columns.
 */

export const IFC_FLOOR_HEIGHT_M = 3.0;
const EXT_WALL_M = 0.23;
const INT_WALL_M = 0.115;
const SLAB_M = 0.15;
const EPS = 0.002; // 2 mm: edges and walls closer than this are treated as the same line

export interface IfcExportStats {
  storeys: number; spaces: number; walls: number; slabs: number; doors: number; windows: number; openings: number;
  skippedOpenings: number;
}

// ── STEP text helpers ─────────────────────────────────────────────────────────

const ID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** A 22-character IFC GlobalId, unique for each counter value. */
function globalId(n: number): string {
  let s = '';
  let v = n + 1;
  for (let i = 0; i < 22; i++) { s = ID_CHARS[v % 64] + s; v = Math.floor(v / 64); }
  return s;
}

/** STEP REAL: always has a decimal point, fixed to 6 places. */
function f(v: number): string {
  const r = Math.round(v * 1e6) / 1e6;
  return (Object.is(r, -0) ? 0 : r).toFixed(6);
}

/** STEP string: ASCII only, single quotes doubled. */
function s(text: string): string {
  return `'${text.replace(/[^\x20-\x7e]/g, '?').replace(/'/g, "''")}'`;
}

class StepWriter {
  private lines: string[] = [];
  private next = 1;
  private guids = 0;

  add(body: string): string {
    const id = `#${this.next++}`;
    this.lines.push(`${id}=${body};`);
    return id;
  }

  guid(): string {
    return s(globalId(this.guids++));
  }

  point3(x: number, y: number, z: number): string {
    return this.add(`IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}))`);
  }

  point2(x: number, y: number): string {
    return this.add(`IFCCARTESIANPOINT((${f(x)},${f(y)}))`);
  }

  dir3(x: number, y: number, z: number): string {
    return this.add(`IFCDIRECTION((${f(x)},${f(y)},${f(z)}))`);
  }

  axis3(origin: [number, number, number], xdir?: [number, number]): string {
    const p = this.point3(origin[0], origin[1], origin[2]);
    const d = xdir ? this.dir3(xdir[0], xdir[1], 0) : '$';
    return this.add(`IFCAXIS2PLACEMENT3D(${p},$,${d})`);
  }

  placement(rel: string | null, axis: string): string {
    return this.add(`IFCLOCALPLACEMENT(${rel ?? '$'},${axis})`);
  }

  /** A rectangle of w x d centred at (cx, cy), extruded by h along +z. Returns the solid. */
  extrudedRect(w: number, d: number, cx: number, cy: number, h: number, identityAxis: string, dirZ: string): string {
    const pos2 = this.add(`IFCAXIS2PLACEMENT2D(${this.point2(cx, cy)},$)`);
    const profile = this.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${pos2},${f(w)},${f(d)})`);
    return this.add(`IFCEXTRUDEDAREASOLID(${profile},${identityAxis},${dirZ},${f(h)})`);
  }

  productShape(ctx: string, solid: string): string {
    const rep = this.add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solid}))`);
    return this.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
  }

  render(name: string, timestamp: string): string {
    return [
      'ISO-10303-21;',
      'HEADER;',
      "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
      `FILE_NAME(${s(name)},${s(timestamp)},('neevv'),(''),'neevv','neevv','');`,
      "FILE_SCHEMA(('IFC4'));",
      'ENDSEC;',
      'DATA;',
      ...this.lines,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n');
  }
}

// ── geometry helpers ─────────────────────────────────────────────────────────

interface WallRec { id: string; seg: Seg }

interface Seg { x0: number; y0: number; x1: number; y1: number; count: number; open: boolean; key: string }

function round3(v: number): number { return Math.round(v * 1000) / 1000; }

function bboxOf(rooms: Room[]): { minX: number; minY: number; maxX: number; maxY: number } {
  return {
    minX: Math.min(...rooms.map((r) => r.x)),
    minY: Math.min(...rooms.map((r) => r.y)),
    maxX: Math.max(...rooms.map((r) => r.x + r.width)),
    maxY: Math.max(...rooms.map((r) => r.y + r.depth)),
  };
}

/** The room's four sides as segments; a side listed in openTo has no wall. */
function roomEdges(r: Room): Seg[] {
  const x0 = r.x, y0 = r.y, x1 = r.x + r.width, y1 = r.y + r.depth;
  const open = new Set(r.openTo ?? []);
  const sides: [string, number, number, number, number][] = [
    ['front', x0, y0, x1, y0],
    ['rear', x0, y1, x1, y1],
    ['left', x0, y0, x0, y1],
    ['right', x1, y0, x1, y1],
  ];
  return sides.map(([side, ax, ay, bx, by]) => {
    const a = [round3(ax), round3(ay)], b = [round3(bx), round3(by)];
    // normalise the direction so the same line from either room gets the same key
    const flip = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
    const [p, q] = flip ? [b, a] : [a, b];
    const key = `${p[0]},${p[1]},${q[0]},${q[1]}`;
    return { x0: p[0], y0: p[1], x1: q[0], y1: q[1], count: 1, open: open.has(side as never), key };
  });
}

// ── the export ───────────────────────────────────────────────────────────────

export function layoutToIfc(layout: Layout, opts: { name?: string; timestamp?: string } = {}): { ifc: string; stats: IfcExportStats } {
  const w = new StepWriter();
  const stats: IfcExportStats = { storeys: 0, spaces: 0, walls: 0, slabs: 0, doors: 0, windows: 0, openings: 0, skippedOpenings: 0 };

  // units and contexts
  const lengthUnit = w.add("IFCSIUNIT($,.LENGTHUNIT.,$,.METRE.)");
  const units = w.add(`IFCUNITASSIGNMENT((${lengthUnit}))`);
  const worldAxis = w.axis3([0, 0, 0]);
  const ctx = w.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${worldAxis},$)`);
  const identity = w.axis3([0, 0, 0]);
  const dirZ = w.dir3(0, 0, 1);

  const project = w.add(
    `IFCPROJECT(${w.guid()},$,${s(opts.name ?? 'neevv layout')},$,$,$,$,(${ctx}),${units})`,
  );

  const siteAxis = w.axis3([0, 0, 0]);
  const sitePlacement = w.placement(null, siteAxis);
  const site = w.add(`IFCSITE(${w.guid()},$,'Site',$,$,${sitePlacement},$,$,.ELEMENT.,$,$,$,$,$)`);

  const buildingPlacement = w.placement(sitePlacement, w.axis3([0, 0, 0]));
  const building = w.add(`IFCBUILDING(${w.guid()},$,'Building',$,$,${buildingPlacement},$,$,.ELEMENT.,$,$,$)`);

  w.add(`IFCRELAGGREGATES(${w.guid()},$,$,$,${project},(${site}))`);
  w.add(`IFCRELAGGREGATES(${w.guid()},$,$,$,${site},(${building}))`);

  const floors: FloorLayout[] = [...layout.floors].sort((a, b) => a.floor - b.floor);
  const openings: LayoutOpening[] = layout.openingsSchedule?.openings ?? [];

  for (const floor of floors) {
    stats.storeys++;
    const elevation = floor.floor * IFC_FLOOR_HEIGHT_M;
    const storeyPlacement = w.placement(buildingPlacement, w.axis3([0, 0, elevation]));
    const storey = w.add(
      `IFCBUILDINGSTOREY(${w.guid()},$,${s(floor.floorLabel || `Level ${floor.floor}`)},$,$,${storeyPlacement},$,$,.ELEMENT.,${f(elevation)})`,
    );
    w.add(`IFCRELAGGREGATES(${w.guid()},$,$,$,${building},(${storey}))`);

    const contained: string[] = [];
    const rooms = floor.rooms.filter((r) => r.width > 0 && r.depth > 0);
    if (rooms.length === 0) continue;
    const bb = bboxOf(rooms);

    // slab under the storey, top at the storey level
    const slabW = round3(bb.maxX - bb.minX), slabD = round3(bb.maxY - bb.minY);
    const slabSolid = w.extrudedRect(slabW, slabD, slabW / 2, slabD / 2, SLAB_M, identity, dirZ);
    const slabPlacement = w.placement(storeyPlacement, w.axis3([bb.minX, bb.minY, -SLAB_M]));
    const slab = w.add(
      `IFCSLAB(${w.guid()},$,'Floor slab',$,$,${slabPlacement},${w.productShape(ctx, slabSolid)},$,.FLOOR.)`,
    );
    contained.push(slab);
    stats.slabs++;

    // spaces for the rooms
    const spaces: string[] = [];
    for (const r of rooms) {
      const solid = w.extrudedRect(round3(r.width), round3(r.depth), round3(r.width) / 2, round3(r.depth) / 2, IFC_FLOOR_HEIGHT_M, identity, dirZ);
      const placement = w.placement(storeyPlacement, w.axis3([round3(r.x), round3(r.y), 0]));
      const space = w.add(
        `IFCSPACE(${w.guid()},$,${s(r.name)},$,$,${placement},${w.productShape(ctx, solid)},${s(r.name)},.ELEMENT.,.SPACE.,$)`,
      );
      spaces.push(space);
      stats.spaces++;
    }
    w.add(`IFCRELAGGREGATES(${w.guid()},$,$,$,${storey},(${spaces.join(',')}))`);

    // walls on the room edges
    const segs = new Map<string, Seg>();
    for (const r of rooms) {
      for (const e of roomEdges(r)) {
        const prev = segs.get(e.key);
        if (prev) { prev.count++; prev.open = prev.open || e.open; }
        else segs.set(e.key, { ...e });
      }
    }
    const isOuter = (sg: Seg): boolean =>
      (Math.abs(sg.x0 - bb.minX) < EPS && Math.abs(sg.x1 - bb.minX) < EPS) ||
      (Math.abs(sg.x0 - bb.maxX) < EPS && Math.abs(sg.x1 - bb.maxX) < EPS) ||
      (Math.abs(sg.y0 - bb.minY) < EPS && Math.abs(sg.y1 - bb.minY) < EPS) ||
      (Math.abs(sg.y0 - bb.maxY) < EPS && Math.abs(sg.y1 - bb.maxY) < EPS);

    const walls = new Map<string, WallRec>();
    for (const sg of segs.values()) {
      if (sg.open) continue; // a side open to the neighbouring room has no wall
      const len = Math.hypot(sg.x1 - sg.x0, sg.y1 - sg.y0);
      if (len < EPS) continue;
      const t = isOuter(sg) ? EXT_WALL_M : INT_WALL_M;
      const lenR = round3(len);
      const dx = (sg.x1 - sg.x0) / len, dy = (sg.y1 - sg.y0) / len;
      const solid = w.extrudedRect(lenR, t, lenR / 2, 0, IFC_FLOOR_HEIGHT_M, identity, dirZ);
      const placement = w.placement(storeyPlacement, w.axis3([sg.x0, sg.y0, 0], [dx, dy]));
      const id = w.add(`IFCWALL(${w.guid()},$,'Wall',$,$,${placement},${w.productShape(ctx, solid)},$,.STANDARD.)`);
      walls.set(sg.key, { id, seg: sg });
      contained.push(id);
      stats.walls++;
    }

    // doors and windows, each with an opening cut through its wall
    const floorOpenings = openings.filter((o) => (o.floor ?? 0) === floor.floor);
    for (const o of floorOpenings) {
      const room = rooms.find((r) => (o.roomId && r.id === o.roomId) || (!o.roomId && r.name === o.room));
      if (!room || !o.face || o.positionMm === undefined || !o.widthMm || !o.heightMm) {
        stats.skippedOpenings++;
        continue;
      }
      const pos = o.positionMm / 1000;
      const along: [number, number] = o.face === 'front' || o.face === 'rear' ? [1, 0] : [0, 1];
      let cx: number, cy: number;
      if (o.face === 'front') { cx = room.x + pos; cy = room.y; }
      else if (o.face === 'rear') { cx = room.x + pos; cy = room.y + room.depth; }
      else if (o.face === 'left') { cx = room.x; cy = room.y + pos; }
      else { cx = room.x + room.width; cy = room.y + pos; }
      const exterior =
        (o.face === 'front' && Math.abs(room.y - bb.minY) < EPS) ||
        (o.face === 'rear' && Math.abs(room.y + room.depth - bb.maxY) < EPS) ||
        (o.face === 'left' && Math.abs(room.x - bb.minX) < EPS) ||
        (o.face === 'right' && Math.abs(room.x + room.width - bb.maxX) < EPS);
      const t = exterior ? EXT_WALL_M : INT_WALL_M;
      const W = o.widthMm / 1000, H = o.heightMm / 1000;
      const sill = (o.sillHeightMm ?? 0) / 1000;
      const sx = cx - along[0] * W / 2, sy = cy - along[1] * W / 2;
      const openingSolid = w.extrudedRect(W, t + 0.02, W / 2, 0, H, identity, dirZ);
      const openingPlacement = w.placement(storeyPlacement, w.axis3([sx, sy, sill], along));
      const opening = w.add(
        `IFCOPENINGELEMENT(${w.guid()},$,'Opening',$,$,${openingPlacement},${w.productShape(ctx, openingSolid)},$,.OPENING.)`,
      );
      stats.openings++;
      contained.push(opening);

      const isDoor = o.type === 'door';
      const elemSolid = w.extrudedRect(W, t, W / 2, 0, H, identity, dirZ);
      const elemPlacement = w.placement(storeyPlacement, w.axis3([sx, sy, sill], along));
      const elem = isDoor
        ? w.add(`IFCDOOR(${w.guid()},$,${s(o.material || 'Door')},$,$,${elemPlacement},${w.productShape(ctx, elemSolid)},$,${f(H)},${f(W)},$,$,$)`)
        : w.add(`IFCWINDOW(${w.guid()},$,${s(o.material || 'Window')},$,$,${elemPlacement},${w.productShape(ctx, elemSolid)},$,${f(H)},${f(W)},$,$,$)`);
      if (isDoor) stats.doors++; else stats.windows++;
      contained.push(elem);

      // the wall it sits in: the wall whose line runs through the opening's centre
      const host = findHostWall(walls, cx, cy, along);
      if (host) w.add(`IFCRELVOIDSELEMENT(${w.guid()},$,$,$,${host},${opening})`);
      w.add(`IFCRELFILLSELEMENT(${w.guid()},$,$,$,${opening},${elem})`);
    }

    // everything on this storey, contained in it
    w.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${w.guid()},$,$,$,(${contained.join(',')}),${storey})`);
  }

  return { ifc: w.render(opts.name ?? 'layout.ifc', opts.timestamp ?? new Date().toISOString().slice(0, 19)), stats };
}

/** The wall whose centre line runs through the opening's centre point, along the opening's direction. */
function findHostWall(walls: Map<string, WallRec>, cx: number, cy: number, along: [number, number]): string | null {
  for (const { id, seg } of walls.values()) {
    if (along[0] === 1) {
      if (seg.y0 === seg.y1 && Math.abs(seg.y0 - cy) < EPS && cx >= seg.x0 - EPS && cx <= seg.x1 + EPS) return id;
    } else if (seg.x0 === seg.x1 && Math.abs(seg.x0 - cx) < EPS && cy >= seg.y0 - EPS && cy <= seg.y1 + EPS) {
      return id;
    }
  }
  return null;
}
