import JSZip from 'jszip';
import type { Layout } from '@/types';

/** House data the Blender script reads (metres, except opening sizes in mm). */
export interface BlenderHouse {
  source: string;
  units: 'metres';
  floorHeightM: number;
  wallExternalM: number;
  wallInternalM: number;
  floors: { floor: number; label: string; rooms: { name: string; type: string; x: number; y: number; w: number; d: number }[] }[];
  openings: { floor: number; room: string; type: string; face: string | null; positionMm: number | null; widthMm: number; heightMm: number; sillHeightMm: number; main: boolean }[];
}

/** Builds the house.json the Blender script reads, from a locked layout. */
export function buildBlenderHouse(layout: Layout): BlenderHouse {
  return {
    source: `neevv layout export: ${layout.name || layout.id}`,
    units: 'metres',
    floorHeightM: 3.0,
    wallExternalM: 0.23,
    wallInternalM: 0.115,
    floors: layout.floors.map((f) => ({
      floor: f.floor,
      label: f.floorLabel,
      rooms: f.rooms.map((r) => ({ name: r.name, type: r.type, x: r.x, y: r.y, w: r.width, d: r.depth })),
    })),
    openings: (layout.openingsSchedule?.openings ?? []).map((o) => ({
      floor: o.floor ?? 0,
      room: o.room,
      type: o.type,
      face: o.face ?? null,
      positionMm: o.positionMm ?? null,
      widthMm: o.widthMm,
      heightMm: o.heightMm,
      sillHeightMm: o.sillHeightMm ?? 0,
      main: !!o.main,
    })),
  };
}

/** Downloads a zip with house.json, the Blender script and the README. */
export async function downloadBlenderPackage(layout: Layout): Promise<void> {
  const [script, readme] = await Promise.all([
    fetch('/blender/neevv_walkthrough.py').then((r) => { if (!r.ok) throw new Error('script'); return r.text(); }),
    fetch('/blender/README.md').then((r) => { if (!r.ok) throw new Error('readme'); return r.text(); }),
  ]);
  const zip = new JSZip();
  zip.file('house.json', JSON.stringify(buildBlenderHouse(layout), null, 1));
  zip.file('neevv_walkthrough.py', script);
  zip.file('README.md', readme);
  const blob = await zip.generateAsync({ type: 'blob' });
  const safe = (layout.name || layout.id || 'plan').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `neevv-walkthrough-${safe}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
