'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CustomRateSheet, Layout, ProjectRequirements } from '../types';
import { estimateLayoutCost, formatCostRange } from '../utils/projectEstimate';
import { CheckCircle, AlertTriangle, ArrowRight, Loader2 } from 'lucide-react';
import { authFetch } from '@/utils/authFetch';
import { generateDesignSeed } from '../utils/drawingPrompts';
import { extractOpeningsSchedule } from '../utils/openingsExtractor';
import { PlanSketch } from './PlanSketch';

export interface PlannerSummary {
  status: 'OK' | 'INFEASIBLE' | 'UNSUPPORTED';
  verdict: string;
  reasons: string[];
  alternatives: { label: string; brief: Record<string, unknown>; verified: boolean; note: string }[];
}

interface Props {
  /** neevv studio: show the cost of each layout before one is chosen */
  studio?: boolean;
  customRates?: CustomRateSheet | null;
  layouts: Layout[];
  onSelect: (layout: Layout) => void;
  vastuEnabled: boolean;
  requirements: ProjectRequirements;
  layoutLocked?: boolean;
  planner?: PlannerSummary | null;
  onApplyAlternative?: (brief: Record<string, unknown>) => void;
  onEditRequirements?: () => void;
}

function buildLayoutPrompt(layout: Layout, requirements: ProjectRequirements): string {
  const plotW = requirements.plotWidthFt || layout.plotWidthFt || layout.plotWidthM;
  const plotD = requirements.plotDepthFt || layout.plotDepthFt || layout.plotDepthM;
  const facing = requirements.facing || 'North';
  const numFloors = requirements.floors?.length || 1;

  const roomList = layout.floors
    .map(fl =>
      `${fl.floorLabel}: ${fl.rooms.map(r => `${r.name} (${Math.round((r.width || 3) * (r.depth || 3) * 10.764)} sqft)`).join(', ')}`
    )
    .join('\n');

  const setbacks = layout.setbacks
    ? `Front: ${layout.setbacks.front}m, Rear: ${layout.setbacks.rear}m, Left: ${layout.setbacks.left}m, Right: ${layout.setbacks.right}m`
    : 'Front: 1.5m, Rear: 1.5m, Left: 1.0m, Right: 1.0m';

  return `Generate a professional architectural floor plan drawing for a residential building.

PLOT: ${plotW} × ${plotD} feet, ${facing}-facing
FLOORS: ${numFloors} (${numFloors === 1 ? 'Ground only' : 'G+' + (numFloors - 1)})
TOTAL BUILT-UP AREA: ${layout.builtUpAreaSqFt} sqft (FSI 1.0)
SETBACKS: ${setbacks}
LAYOUT STRATEGY: ${layout.name} — ${layout.description || ''}

ROOMS:
${roomList}

DRAWING REQUIREMENTS:
- Professional black-and-white engineering drawing style
- External walls: 230mm double-line (0.7mm weight)
- Internal partitions: 150mm (0.4mm weight)
- Show all doors (with swing arcs), windows, and openings
- IS 962:1989 hatching for wet areas (kitchen, bathroom, toilet) at 45°
- Dimension chains with tick marks showing room sizes in mm
- Grid circles with alphanumeric labels (A, B, C for columns; 1, 2, 3 for rows)
- Structural columns shown as filled 230×300mm rectangles
- North arrow indicator
- Room names labeled clearly inside each room
- Staircase with UP/DN arrows if multi-floor
- Scale: 1:100
- Clean white background, no color fills
- Title: "${layout.name} — ${plotW}×${plotD} ft ${facing}-facing"

SCHEDULE OF OPENINGS (MANDATORY — include as a table in the drawing):
| Opening | Type | Width (mm) | Height (mm) | Sill Height (mm) |
Show all doors (D1, D2...) and windows (W1, W2...) with sizes.
Main door: 1050×2100mm, Internal doors: 900×2100mm, Bathroom: 750×2100mm
Windows: Bedroom 1500×1200mm sill 900mm, Kitchen 1200×1050mm sill 1050mm, Bathroom 600×450mm sill 1800mm

SPELLING: SCHEDULE, REINFORCEMENT, WATERPROOFING, CALCULATION, ABBREVIATION, STAIRCASE

IMPORTANT: Use building footprint (post-setback dimensions), not raw plot size for the plan outline.
The Schedule of Openings table MUST appear clearly on every layout — position it in an empty area of the drawing.`;
}

export const LayoutSelector: React.FC<Props> = ({ studio = false, customRates, layouts, onSelect, vastuEnabled, requirements, layoutLocked = false, planner, onApplyAlternative, onEditRequirements }) => {
  const isComputed = (l: Layout) => !!l.plannerVersion;
  const costs = useMemo(() => (studio ? layouts.map((l) => (isComputed(l) ? estimateLayoutCost(l, requirements, customRates) : null)) : []), [studio, layouts, requirements, customRates]);
  const lockLayout = (layout: Layout) => onSelect({ ...layout, designSeed: generateDesignSeed(), openingsSchedule: layout.openingsSchedule ?? extractOpeningsSchedule(layout) });
  const [planImages, setPlanImages] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const generatePlanImage = useCallback(async (layout: Layout) => {
    setLoading(prev => ({ ...prev, [layout.id]: true }));
    setErrors(prev => ({ ...prev, [layout.id]: '' }));

    try {
      const prompt = buildLayoutPrompt(layout, requirements);
      const res = await authFetch('/api/generate-drawing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          drawingType: 'ground_floor',
        }),
      });

      const data = await res.json();
      if (data.imageDataUri) {
        setPlanImages(prev => ({ ...prev, [layout.id]: data.imageDataUri }));
      } else {
        setErrors(prev => ({ ...prev, [layout.id]: data.error || 'Failed to generate plan' }));
      }
    } catch {
      setErrors(prev => ({ ...prev, [layout.id]: 'Network error' }));
    } finally {
      setLoading(prev => ({ ...prev, [layout.id]: false }));
    }
  }, [requirements]);

  useEffect(() => {
    // Generate AI plan images for all 3 layouts in parallel
    layouts.forEach(layout => {
      if (isComputed(layout)) return; // computed plans are drawn from geometry — no AI call
      if (!planImages[layout.id] && !loading[layout.id]) {
        generatePlanImage(layout);
      }
    });
  }, [layouts]); // eslint-disable-line react-hooks/exhaustive-deps

  const numFloors = requirements.floors.length;
  const computedMode = layouts.length > 0 && layouts.every(isComputed);

  if (planner && planner.status !== 'OK' && layouts.length === 0) {
    const unsupported = planner.status === 'UNSUPPORTED';
    return (
      <div className="p-4 max-w-2xl mx-auto space-y-4">
        <div className="text-center">
          <h2 className="text-lg font-bold text-gray-800">{unsupported ? 'Compact plot designs are coming soon' : 'Your brief needs an adjustment'}</h2>
          <p className="text-sm text-gray-600 mt-1">{planner.verdict}</p>
        </div>
        {planner.reasons.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-gray-700 mb-2">Why</div>
            <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
              {planner.reasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        )}
        {unsupported ? (
          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-gray-700">Meanwhile you can</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <a href="/interiors" className="btn btn-sm btn-outline">Design home interiors</a>
              <a href="/room" className="btn btn-sm btn-outline">Design a single room</a>
              <a href="/upload" className="btn btn-sm btn-outline">Upload your plan</a>
            </div>
          </div>
        ) : planner.alternatives.length > 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-gray-700">Options our architects suggest (nothing changes until you choose)</div>
            {planner.alternatives.map((a, i) => {
              const actionable = Object.keys(a.brief).length > 0;
              return (
                <div key={i} className="flex items-center justify-between gap-3 border border-gray-100 rounded-lg p-2">
                  <div>
                    <div className="text-sm font-medium text-gray-800">{a.label}</div>
                    <div className="text-[11px] text-gray-500">{a.note}</div>
                  </div>
                  {actionable && onApplyAlternative && (
                    <button className="btn btn-xs text-white" style={{ backgroundColor: 'var(--color-primary)' }} onClick={() => onApplyAlternative(a.brief)}>Use this</button>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
        {onEditRequirements && (
          <button className="btn btn-sm btn-outline w-full" onClick={onEditRequirements}>← Edit requirements</button>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 max-w-6xl mx-auto">
      {/* Header: short. The plans come first; the checks text is one tap away */}
      <div className="text-center mb-2">
        <h2 className="text-lg font-bold text-gray-800">{studio ? 'Compare layouts' : computedMode ? 'Pick your plan' : 'Pick your floor plan'}</h2>
        <p className="text-sm text-gray-500 mt-1">{studio ? 'Choose one to present. The drawings and BOQ follow it.' : 'Lock one. Drawings and BOQ follow it.'}</p>
        {computedMode && planner?.verdict && (
          <p className="text-sm font-medium mt-2" style={{ color: 'var(--color-primary)' }}>{planner.verdict}</p>
        )}
        <details className="mt-2 text-left text-xs text-gray-400">
          <summary className="cursor-pointer text-center list-none underline decoration-dotted">How this was checked</summary>
          <p className="mt-1 text-center">
            {computedMode
              ? 'Sizes in mm • Room sizes checked against the NBC minimums we apply • Setbacks and FSI are assumptions unless you entered them'
              : 'AI-rendered floor plans • Best Vastu placement'}
          </p>
        </details>
      </div>

      {/* Auto-downgrade notice */}
      {layouts.some(l => l.downgradeNote) && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800 flex items-start gap-2">
          <span className="text-amber-500 mt-0.5">⚠️</span>
          <span>{layouts.find(l => l.downgradeNote)?.downgradeNote}</span>
        </div>
      )}

      {/* Layout Grid */}
      <div className={`grid grid-cols-1 gap-4 ${studio && layouts.length < 3 ? (layouts.length === 1 ? 'max-w-2xl mx-auto' : 'lg:grid-cols-2') : 'lg:grid-cols-3'}`}>
        {layouts.map((layout, index) => {
          const perFloorSqFt = layout.effectivePerFloorSqFt ?? Math.round(layout.builtUpAreaSqFt / (layout.numFloors || numFloors));
          return (
            <div
              key={`${index}-${layout.id}`}
              className="bg-white border-2 rounded-xl overflow-hidden transition-all hover:shadow-lg cursor-pointer group"
              style={{ borderColor: '#e5e5e5', position: 'relative' }}
              onClick={() => (isComputed(layout) || !loading[layout.id]) && lockLayout(layout)}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-primary)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = '#e5e5e5'; }}
            >
              {/* Floor Plan Image */}
              <div className="bg-white p-2 border-b flex items-center justify-center" style={{ minHeight: '300px' }}>
                {isComputed(layout) ? (
                  <PlanSketch layout={layout} facing={requirements.facing} compact />
                ) : loading[layout.id] ? (
                  <div className="flex flex-col items-center gap-3 py-8">
                    <Loader2 size={32} className="animate-spin" style={{ color: 'var(--color-primary)' }} />
                    <p className="text-sm text-gray-500">Generating {layout.name}...</p>
                    <p className="text-[10px] text-gray-400">neevv Generation Pro is drafting your plan</p>
                  </div>
                ) : planImages[layout.id] ? (
                  <img
                    src={planImages[layout.id]}
                    alt={`${layout.name} floor plan`}
                    className="w-full h-auto"
                    style={{ maxHeight: '360px', objectFit: 'contain' }}
                  />
                ) : errors[layout.id] ? (
                  <div className="flex flex-col items-center gap-2 py-8">
                    <AlertTriangle size={24} className="text-amber-500" />
                    <p className="text-sm text-gray-500">{errors[layout.id]}</p>
                    <button
                      className="text-xs px-3 py-1 rounded-md text-white"
                      style={{ backgroundColor: 'var(--color-primary)' }}
                      onClick={(e) => { e.stopPropagation(); generatePlanImage(layout); }}
                    >
                      Retry
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Layout Info */}
              <div className="p-3 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-sm text-gray-800">{layout.name}</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">{layout.description}</p>
                  </div>
                  <ArrowRight size={16} className="text-green-600 mt-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>

                {studio && costs[index] && (
                  <div className="flex items-baseline justify-between gap-2 border-y border-gray-200 py-2">
                    <span className="text-xs text-gray-600">Estimated cost</span>
                    <span className="text-lg font-bold text-studio-ink">{formatCostRange(costs[index]!)}</span>
                  </div>
                )}

                {/* Metrics Row */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="bg-gray-50 rounded-lg p-1.5 text-center">
                    <div className="text-xs font-bold text-gray-800">{layout.builtUpAreaSqFt}</div>
                    <div className="text-[9px] text-gray-500">Total Sq.Ft</div>
                  </div>
                  {vastuEnabled && (
                    <div className="bg-gray-50 rounded-lg p-1.5 text-center">
                      <div className={`text-xs font-bold ${
                        layout.vastuScore >= 70 ? 'text-green-600' :
                        layout.vastuScore >= 40 ? 'text-amber-600' : 'text-red-600'
                      }`}>
                        {layout.vastuScore}%
                      </div>
                      <div className="text-[9px] text-gray-500">Vastu</div>
                    </div>
                  )}
                  {isComputed(layout) ? (() => {
                    const ch = layout.plannerChecks ?? [];
                    const pass = ch.filter(c => c.status === 'PASS').length;
                    const warn = ch.filter(c => c.status === 'WARNING').length;
                    return (
                      <div className="bg-gray-50 rounded-lg p-1.5 text-center" title="Automated checks against the plan geometry — not professional approval">
                        <div className={`text-xs font-bold ${warn ? 'text-amber-600' : 'text-green-600'}`}>{pass}/{ch.length}</div>
                        <div className="text-[9px] text-gray-500">Checks passed{warn ? ` · ${warn} note${warn > 1 ? 's' : ''}` : ''}</div>
                      </div>
                    );
                  })() : (
                    <div className="bg-gray-50 rounded-lg p-1.5 text-center">
                      <div className="text-xs font-bold text-gray-700">{layout.nbcCompliant ? 'OK' : '~'}</div>
                      <div className="text-[9px] text-gray-500">Room sizes</div>
                    </div>
                  )}
                </div>

                {/* Room counts */}
                <div className="flex flex-wrap gap-1">
                  {layout.floors.map((fl) => (
                    <span key={fl.floor} className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                      {fl.floorLabel}: {fl.rooms.length} rooms
                    </span>
                  ))}
                </div>

                {/* Area verification badge — clear total vs per-floor */}
                {isComputed(layout) ? (
                  <div className="space-y-1">
                    <div className="text-[9px] text-gray-700 bg-gray-50 rounded px-2 py-1">
                      {layout.numFloors === 1 ? 'Single storey' : `G+${(layout.numFloors ?? 1) - 1}`} • {perFloorSqFt} sqft/floor • FSI used {layout.fsiUsed} of {layout.fsiValue} ({layout.fsiSource === 'customer' ? 'your entry' : 'assumed'})
                    </div>
                    {layout.parkingNote && <div className="text-[9px] text-gray-500 px-2">{layout.parkingNote}</div>}
                    {(layout.plannerChecks ?? []).filter(c => c.status === 'WARNING').length > 0 && (
                      <details className="text-[10px] text-amber-700 px-2" onClick={(e) => e.stopPropagation()}>
                        <summary className="cursor-pointer">Architect's notes</summary>
                        <ul className="list-disc pl-4 mt-1 space-y-0.5">
                          {(layout.plannerChecks ?? []).filter(c => c.status === 'WARNING').map((c, i) => <li key={i}>{c.item}: {c.detail}</li>)}
                        </ul>
                      </details>
                    )}
                  </div>
                ) : (
                  <div className="text-[9px] text-gray-700 bg-gray-50 rounded px-2 py-1">
                    Total: {layout.builtUpAreaSqFt} sqft{numFloors > 1 ? ` • ${perFloorSqFt} sqft/floor` : ''}
                  </div>
                )}

                {/* Select Button */}
                <button
                  className="w-full py-2 rounded-lg text-sm font-semibold transition-all text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--color-primary)' }}
                  disabled={!isComputed(layout) && loading[layout.id]}
                  onClick={(e) => { e.stopPropagation(); lockLayout(layout); }}
                >
                  {!isComputed(layout) && loading[layout.id] ? 'Generating...' : studio ? 'Choose this layout' : '🔒 Lock This Layout →'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="bg-gray-50 rounded-xl p-3 mt-4">
        <div className="text-[10px] font-semibold text-gray-600 mb-2">DRAWING STANDARDS</div>
        <div className="flex flex-wrap gap-3 text-[10px] text-gray-500">
          <span>■ External wall: 230mm (0.7mm weight)</span>
          <span>│ Internal partition: 150mm (0.4mm weight)</span>
          <span>▨ Wet area: 45° hatching (IS 962)</span>
          <span>◼ Structural column: 230×300mm</span>
          <span>┤ Dimension chain: tick marks with mm values</span>
        </div>
      </div>
    </div>
  );
};
