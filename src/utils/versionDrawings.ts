import { authFetch } from './authFetch';
import { getActiveProjectId, setActiveProjectId } from './activeProject';
import { buildingSheets, downloadCADSet, downloadVectorPDF } from './drawingSetExport';
import { extractOpeningsSchedule } from './openingsExtractor';
import { designProject } from './projectEstimate';
import { studioProjectName } from './projectName';
import { setSheetStyle, sheetStyle } from './sheetStyle';
import type { VectorSheet } from './vectorCanvas';
import type { VersionDesign } from './versions';

/** The sheets of a version, drawn from its locked design. The sheet style must be the version's own. */
export function versionSheets(d: VersionDesign): VectorSheet[] {
  const layout = { ...d.layout, openingsSchedule: d.layout.openingsSchedule ?? extractOpeningsSchedule(d.layout) }, open = getActiveProjectId();
  const { structuralResult, bbsResult } = designProject(layout, d.requirements, true);
  setActiveProjectId(d.projectId); // the reference in the title strip
  try { return buildingSheets(layout, d.requirements, { ...structuralResult, bbsEntries: bbsResult.entries, bbsSummary: bbsResult.summary }, d.boq); } finally { setActiveProjectId(open); }
}

/** Downloads the drawings of a version with its number, time, practice name and logo as they were when it was sent. */
export async function downloadVersion(token: string, kind: 'pdf' | 'dxf'): Promise<void> {
  const r = await authFetch(`/api/share?design=${encodeURIComponent(token)}`), d = await r.json();
  if (!r.ok || !d.design) throw new Error(d.error || 'No design');
  const design: VersionDesign = d.design, before = sheetStyle(), name = studioProjectName(design.requirements), v = design.stamp.no;
  await setSheetStyle({ practice: design.pro.practice, logo: design.pro.logo, version: { ...design.stamp, sent: true } });
  try {
    const sheets = versionSheets(design);
    if (kind === 'pdf') await downloadVectorPDF(sheets, `${name} version ${v} drawings`, `${name}, version ${v}, draft drawings`); else downloadCADSet(sheets, `${name} version ${v}`);
  } finally { await setSheetStyle(before); }
}
