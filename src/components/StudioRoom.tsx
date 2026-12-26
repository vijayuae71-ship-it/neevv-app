'use client';

import React from 'react';
import type { Wall } from '@/utils/singleRoom';
import { FrameAction, FrameTitle } from './StudioFrame';
import { studioProjectName } from '@/utils/projectName';
import { Choices, LineField, LineSelect, ScreenTitle } from './StudioFields';

export interface RoomBrief { type: string; width: number; depth: number; style: string; door: Wall; window: Wall | 'none' }
interface Props {
  rooms: { id: string; name: string; defaultW: number; defaultD: number }[];
  looks: { id: string; name: string }[];
  value: RoomBrief;
  onChange: (next: Partial<RoomBrief>) => void;
  onDone: () => void;
}
const WALLS = [{ value: 'front', label: 'Front wall' }, { value: 'rear', label: 'Back wall' }, { value: 'left', label: 'Left wall' }, { value: 'right', label: 'Right wall' }];
const fits = (n: number) => n >= 4 && n <= 30;

/** neevv studio: the brief for a single room. */
export default function StudioRoom({ rooms, looks, value: v, onChange, onDone }: Props) {
  const ready = !!v.type && fits(v.width) && fits(v.depth);
  const size = (key: 'width' | 'depth', label: string) => (
    <LineField label={label} type="number" inputMode="decimal" min={4} max={30} value={v[key] || ''} aria-invalid={!fits(v[key])} onChange={(e) => onChange({ [key]: e.target.value === '' ? 0 : Number(e.target.value) })}>
      {!fits(v[key]) && <span className="mt-1 text-[15px] text-red-700">Between 4 and 30 ft</span>}
    </LineField>
  );
  return (
    <div>
      {ready && <FrameTitle name={studioProjectName({ plotWidthFt: v.width, plotDepthFt: v.depth }, 'room_design')} />}
      <ScreenTitle title="Design a room">Pick the room, its size and a look. You get the plan, wall drawings and pictures.</ScreenTitle>
      <div className="grid lg:grid-cols-2">
        <section className="border-b border-studio-ink px-4 py-6 md:px-7 lg:border-b-0 lg:border-r">
          <Choices legend="Room" options={rooms.map((r) => ({ value: r.id, label: r.name }))} value={v.type || undefined}
            onPick={(id) => { const r = rooms.find((x) => x.id === id)!; onChange({ type: id, width: r.defaultW, depth: r.defaultD }); }} />
        </section>
        <section className="space-y-8 px-4 py-6 md:px-7">
          {v.type ? (<>
            <div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-5">
                {size('width', 'Width inside the walls, ft')}{size('depth', 'Depth inside the walls, ft')}
                <LineSelect label="Door on" options={WALLS} value={v.door} onChange={(e) => onChange({ door: e.target.value as Wall })} />
                <LineSelect label="Window on" options={[...WALLS, { value: 'none', label: 'No window' }]} value={v.window} onChange={(e) => onChange({ window: e.target.value as Wall | 'none' })} />
              </div>
              <p className="mt-4 text-[15px] text-studio-body">{ready && <><b className="text-studio-ink">{Math.round(v.width * v.depth)} sq ft</b> of floor. </>}The front wall is at the top of the plan, and width runs along it. Furniture is placed around the door and window.</p>
            </div>
            <Choices small legend="Look" options={looks.map((l) => ({ value: l.id, label: l.name }))} value={v.style} onPick={(style) => onChange({ style })} />
          </>) : <p className="text-studio-body">Pick a room to set its size, door, window and look.</p>}
        </section>
      </div>
      <FrameAction label="Design this room" onClick={onDone} disabled={!ready} />
    </div>
  );
}
