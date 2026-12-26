'use client';

import React, { useMemo, useState } from 'react';
import { Layout, ProjectRequirements, RoomInterior } from '../types';
import { Download, AlertTriangle, FileDown, Loader2 } from 'lucide-react';
import { generateProgrammaticDrawing, interiorOptions, sheetNumber } from '@/utils/drawingEngine';
import Room3D from './Room3D';
import InteriorEditPanel from './InteriorEditPanel';
import { Pencil } from 'lucide-react';
import { useSheetStyle } from '@/hooks/useSheetStyle';
import { interiorSheets, downloadVectorPDF, downloadCADSet } from '@/utils/drawingSetExport';

/**
 * Interior sheets for each room, drawn in code from the locked plan and the customer's selection
 * (same furniture, points and areas as the interior BOQ). No AI involved.
 */
interface Props { layout: Layout; rooms: RoomInterior[]; requirements: ProjectRequirements; onRoomChange?: (next: RoomInterior) => void }

const SHEETS: { key: string; label: string }[] = [
  { key: 'int_furniture', label: 'Furniture Layout' },
  { key: 'int_rcp', label: 'Ceiling (RCP)' },
  { key: 'int_electrical', label: 'Electrical & Lighting' },
  { key: 'int_flooring', label: 'Flooring' },
  { key: 'int_elevations', label: 'Wall Elevations' },
  { key: 'int_woodwork', label: 'Woodwork' },
];
const SKIP = new Set(['staircase', 'passage', 'parking', 'store', 'utility', 'lift', 'shaft']);

const InteriorDrawings: React.FC<Props> = ({ layout, rooms, requirements, onRoomChange }) => {
  const allRooms = useMemo(() => layout.floors.flatMap(f => f.rooms).filter(r => !SKIP.has(r.type) && rooms.some(ri => ri.roomId === r.id)), [layout, rooms]);
  const [roomId, setRoomId] = useState(allRooms[0]?.id ?? '');
  const [sheet, setSheet] = useState('int_furniture');
  const [choice, setChoice] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const { key: look } = useSheetStyle();
  const interior = rooms.find(r => r.roomId === roomId);
  const room = allRooms.find(r => r.id === roomId);

  const options = useMemo(() => {
    try { return roomId ? interiorOptions(layout, requirements, roomId, interior) : []; } catch { return []; }
  }, [layout, requirements, roomId, interior]);
  const option = Math.min(choice[roomId] ?? 0, Math.max(0, options.length - 1));

  const render = (type: string, rid = roomId, opt = option): { uri: string; error: string | null } => {
    try {
      return { uri: generateProgrammaticDrawing(type, layout, requirements, undefined, null, 'GF', { roomId: rid, interior: rooms.find(r => r.roomId === rid), option: opt }), error: null };
    } catch (e: any) { return { uri: '', error: e?.message || 'Could not draw this sheet' }; }
  };
  const current = useMemo(() => (look && roomId && sheet !== '3d' ? render(sheet) : { uri: '', error: null }), [roomId, sheet, option, layout, requirements, rooms, look]); // eslint-disable-line react-hooks/exhaustive-deps

  const fileName = (type: string) => `neevv-${sheetNumber(type, 0)}-${(room?.name || 'room').replace(/\W+/g, '-')}.png`;
  const download = (uri: string, name: string) => { const a = document.createElement('a'); a.href = uri; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };

  /** All six sheets of the selected room as a vector PDF, or as CAD (one DXF per sheet). */
  const downloadSet = async (kind: 'pdf' | 'cad') => {
    setBusy(true);
    try {
      await new Promise(r => setTimeout(r, 30));
      const sheets = interiorSheets(layout, requirements, roomId, interior, option), name = `neevv-interior-${room?.name || 'room'}`;
      if (kind === 'pdf') await downloadVectorPDF(sheets, name, `${room?.name ?? 'Room'} — interior drawings`); else downloadCADSet(sheets, name);
    } finally { setBusy(false); }
  };

  if (!allRooms.length) return <div className="p-6 text-sm text-gray-500">No rooms with an interior selection yet.</div>;

  const sheetLabel = sheet === '3d' ? '3D view' : SHEETS.find(x => x.key === sheet)?.label ?? '';
  return <div className="space-y-2 pb-4">
    {/* Pickers: room and sheet. Arrangement only when there is more than one. */}
    <div className="flex gap-2 px-1 pt-2">
      <select aria-label="Room" value={roomId} onChange={e => setRoomId(e.target.value)} className="select select-bordered select-sm flex-1 min-w-0">
        {allRooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <select aria-label="Sheet" value={sheet} onChange={e => setSheet(e.target.value)} className="select select-bordered select-sm flex-1 min-w-0">
        {SHEETS.map(s => <option key={s.key} value={s.key}>{sheetNumber(s.key, 0)} {s.label}</option>)}
        <option value="3d">3D view</option>
      </select>
    </div>
    {options.length > 1 && <div className="px-1">
      <select aria-label="Arrangement" value={option} onChange={e => setChoice(c => ({ ...c, [roomId]: Number(e.target.value) }))} className="select select-bordered select-xs w-full">
        {options.map((o, i) => <option key={i} value={i}>Arrangement {i + 1}: {o.label ?? 'option'}</option>)}
      </select>
    </div>}

    {current.error && <div className="mx-1 bg-red-50 border border-red-200 rounded-lg px-4 py-2 flex items-center gap-2"><AlertTriangle size={16} className="text-red-600" /><span className="text-sm text-red-800">{current.error}</span></div>}
    {options[option]?.omitted.length ? <div className="mx-1 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm text-amber-900">
      Doesn&apos;t fit in this room: {options[option].omitted.join(', ')}. Remove it in the mood board or choose a smaller size.</div> : null}

    {/* The drawing takes the screen width */}
    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
      {sheet === '3d' ? (options[option] ? <div className="p-2"><Room3D plan={options[option]} interior={interior} /></div> : <div className="py-24 text-center text-sm text-gray-400">Select a room.</div>)
        : current.uri ? <img src={current.uri} alt={`${sheetLabel} — ${room?.name ?? ''}`} className="w-full h-auto" /> : <div className="py-24 text-center text-sm text-gray-400">Select a room.</div>}
    </div>

    {/* One main action; the rest are small links */}
    <button onClick={() => downloadSet('pdf')} disabled={busy}
      className="w-full bg-blue-600 text-white px-4 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-60 flex items-center justify-center gap-2 text-sm font-semibold">
      {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />} Download PDF (all sheets of this room)
    </button>
    <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
      <button onClick={() => current.uri && download(current.uri, fileName(sheet))} disabled={!current.uri || sheet === '3d'} className="text-gray-600 underline decoration-dotted disabled:opacity-40 flex items-center gap-1"><Download size={12} /> This sheet as image</button>
      {onRoomChange && interior && <button onClick={() => setEditing(v => !v)} className="text-amber-700 underline decoration-dotted flex items-center gap-1"><Pencil size={12} /> {editing ? 'Close edit' : 'Edit room'}</button>}
      <details className="relative">
        <summary className="list-none cursor-pointer text-gray-500 underline decoration-dotted">For architects &amp; engineers</summary>
        <div className="absolute left-1/2 -translate-x-1/2 z-20 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-3 shadow-lg text-xs text-gray-600 space-y-2">
          <p>CAD files of these sheets (DXF). Open in AutoCAD, BricsCAD or LibreCAD; in AutoCAD use Save As → DWG.</p>
          <button onClick={() => downloadSet('cad')} disabled={busy} className="w-full border border-gray-300 rounded-md px-3 py-1.5 hover:bg-gray-50 disabled:opacity-60 flex items-center justify-center gap-2"><FileDown size={12} /> Download CAD set (DXF)</button>
        </div>
      </details>
    </div>

    {editing && interior && onRoomChange && <InteriorEditPanel key={interior.roomId} room={interior}
      onApply={(next) => { onRoomChange(next); setEditing(false); }} onClose={() => setEditing(false)} />}
    <p className="text-center text-[10px] text-gray-400 px-2">Drawn from the locked plan and your selections • PRELIMINARY DESIGN — VERIFY WITH LICENSED PROFESSIONAL BEFORE EXECUTION</p>
  </div>;
};
export default InteriorDrawings;
