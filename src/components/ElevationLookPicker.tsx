'use client';

import React, { useState } from 'react';
import { LOOK_PRESETS, designSeedFromPreset, generateDesignSeed, presetOfSeed, type DesignSeed } from '../utils/drawingPrompts';

/** Lets the customer choose how the outside of the house looks. The choice is saved with the layout. */
export default function ElevationLookPicker({ seed, onChange }: { seed?: DesignSeed; onChange: (s: DesignSeed) => void }) {
  const [open, setOpen] = useState(false);
  const cur = presetOfSeed(seed);
  const label = cur ? cur.name : seed ? `Surprise look ${seed.seedId}` : 'Not chosen';
  return (
    <div className="relative">
      <button type="button" className="btn btn-xs btn-outline gap-1" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        Outside look: <b>{label}</b>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1 w-[min(92vw,360px)] rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
          <p className="mb-2 text-xs text-gray-600">This decides colours, facade, windows, roof and garden in the elevations and 3D views. Drawings you already made stay saved; switching back brings them back.</p>
          <div className="grid gap-1.5">
            {LOOK_PRESETS.map(p => (
              <button key={p.id} type="button" onClick={() => { const s = designSeedFromPreset(p.id); if (s) onChange(s); setOpen(false); }}
                className={`rounded-lg border px-3 py-2 text-left text-sm ${cur?.id === p.id ? 'border-green-600 bg-green-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                <b>{p.name}</b><span className="block text-xs text-gray-500">{p.blurb}</span>
              </button>
            ))}
            <button type="button" onClick={() => { onChange(generateDesignSeed()); setOpen(false); }} className="rounded-lg border border-dashed border-gray-300 px-3 py-2 text-left text-sm hover:bg-gray-50">
              <b>Surprise me</b><span className="block text-xs text-gray-500">A new random mix each time you press</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
