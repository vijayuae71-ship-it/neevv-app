import { getAdminDb } from '@/lib/firebase-admin';
import { renderFloorPlanSVG } from '@/utils/renderFloorPlan';
import { getPro, type ProProfile } from '@/utils/proProfile';
import { cityToday, studioProjectName } from '@/utils/projectName';
import { cleanNote } from '@/utils/clientNote';
import { validProjectId } from '@/utils/projectAssets';
import type { BOQ, BudgetRange, Layout, ProjectRequirements } from '@/types';

/**
 * What a client sees on a share link: a frozen copy made when the link is created.
 * It holds no account details, only the project's plan, a cost summary, chosen room pictures and the professional's business card.
 */
export type ShareSnapshot = {
  pro: Pick<ProProfile, 'businessName' | 'role' | 'city' | 'tagline' | 'phone' | 'email' | 'logo' | 'colour' | 'personName'> | null;
  title: string;
  note?: string; // the professional's own words; left out when empty
  facts: { label: string; value: string }[];
  rooms: { name: string; area: string }[];
  planSvg: string; // ground floor plan, shown as an image (never inserted as markup)
  cost: { total: number; perSqFt: number; lines: { label: string; amount: number }[] } | null;
  pictures: { id: string; room: string; style: string; beforeId: string }[];
  /** links made in neevv studio: the plan as data, so every floor can be drawn, and the client can answer */
  studio?: { layout: Layout; facing: string; finish: BudgetRange; sqft: number };
};

/** Only what the plan picture is drawn from. */
export const planOnly = (l: Layout): Layout => JSON.parse(JSON.stringify({
  id: l.id, name: l.name, buildableWidthM: l.buildableWidthM, buildableDepthM: l.buildableDepthM,
  floors: l.floors.map((f) => ({ floor: f.floor, floorLabel: f.floorLabel, rooms: f.rooms.map((r) => ({ id: r.id, type: r.type, name: r.name, x: r.x, y: r.y, width: r.width, depth: r.depth, openTo: r.openTo })) })),
  openingsSchedule: { openings: l.openingsSchedule?.openings ?? [] },
}));

export const STYLE_NAME: Record<string, string> = {
  modern_minimalist: 'Modern minimalist', contemporary_indian: 'Contemporary Indian', traditional: 'Traditional', industrial: 'Industrial', scandinavian: 'Scandinavian',
};
const CAT: Record<string, string> = { structural: 'Structure', masonry: 'Walls and masonry', finishing: 'Finishes', mep: 'Plumbing and electrical', doors_windows: 'Doors and windows', misc: 'Other' };

export async function buildSnapshot(userId: string, projectId: string, restyleIds: string[], studio = false): Promise<{ error: string; status: number } | { snap: ShareSnapshot; project: { layout: Layout; requirements: ProjectRequirements; boq: BOQ | null } }> {
  if (!validProjectId(projectId)) return { error: 'That project was not found.', status: 404 };
  const db = getAdminDb();
  const doc = await db.collection('projects').doc(projectId).get();
  const p = doc.data();
  if (!doc.exists || !p || p.userId !== userId) return { error: 'That project was not found.', status: 404 };
  const layout = p.selectedLayout, req = p.requirements;
  if (!layout || !req) return { error: 'Choose a layout in this project first, then share it.', status: 400 };

  const pro = await getPro(userId);
  let planSvg = '';
  if (!studio) try { planSvg = renderFloorPlanSVG(layout, req); } catch { planSvg = ''; }
  const ground = layout.floors?.[0]?.rooms ?? [];
  const sqft = Math.round(layout.totalBuiltUpSqFt ?? layout.builtUpAreaSqFt ?? 0);
  const beds = (layout.floors ?? []).flatMap((f: any) => f.rooms).filter((r: any) => r.type === 'bedroom' || r.type === 'master_bedroom').length;
  const facts = [
    { label: 'Plot', value: `${req.plotWidthFt} × ${req.plotDepthFt} ft` },
    { label: 'Facing', value: String(req.facing) },
    { label: 'Built-up area', value: sqft ? `${sqft.toLocaleString('en-IN')} sq ft` : '-' },
    { label: 'Floors', value: String(layout.numFloors ?? layout.floors?.length ?? 1) },
    { label: 'Bedrooms', value: String(beds) },
  ];
  const rooms = ground.slice(0, 24).map((r: any) => ({ name: String(r.name ?? r.type).slice(0, 40), area: `${Math.round(r.width * r.depth * 10.764)} sq ft` }));

  let cost: ShareSnapshot['cost'] = null;
  const boq = p.boq;
  if (boq?.lineItems?.length && boq.totalCost > 0) {
    const by: Record<string, number> = {};
    for (const li of boq.lineItems) by[li.category] = (by[li.category] ?? 0) + (Number(li.amount) || 0);
    cost = { total: Math.round(boq.totalCost), perSqFt: Math.round(boq.costPerSqFt ?? 0), lines: Object.entries(by).map(([k, v]) => ({ label: CAT[k] ?? k, amount: Math.round(v) })).sort((a, b) => b.amount - a.amount) };
  }

  const pictures: ShareSnapshot['pictures'] = [];
  for (const rid of restyleIds.slice(0, 6)) {
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(rid)) continue;
    const r = await db.collection('customers').doc(userId).collection('restyles').doc(rid).get();
    const d = r.data();
    if (r.exists && d?.imageId && d?.photoId) pictures.push({ id: d.imageId, room: String(d.roomName || 'Room').slice(0, 40), style: STYLE_NAME[d.style] ?? String(d.style ?? ''), beforeId: d.photoId });
  }

  const snap: ShareSnapshot = {
    pro: pro ? { businessName: pro.businessName, role: pro.role, city: studio ? cityToday(pro.city) : pro.city, tagline: pro.tagline, phone: pro.phone, email: pro.email, logo: pro.logo, colour: pro.colour, personName: pro.personName ?? '' } : null,
    title: String((studio ? studioProjectName(req, p.mode) : p.name) || 'Home design').slice(0, 80), facts, rooms, planSvg, cost, pictures,
    ...(studio ? { studio: { layout: planOnly(layout), facing: String(req.facing), finish: req.budget ?? 'standard', sqft: Math.round(layout.builtUpAreaSqFt ?? sqft) } } : {}),
    ...(cleanNote(p.clientNote) ? { note: cleanNote(p.clientNote) } : {}),
  };
  if (JSON.stringify(snap).length > 900_000) return { error: 'This project is too large to share as a link. Try a smaller one.', status: 413 };
  return { snap, project: { layout, requirements: req, boq: p.boq ?? null } };
}
