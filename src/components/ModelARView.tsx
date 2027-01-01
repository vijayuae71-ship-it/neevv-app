'use client';

import React, { useRef, useEffect, useState } from 'react';
import { useEdition } from '@/hooks/useEdition';
import { Layout, ProjectRequirements } from '../types';
import { loadModelViewer, loadThree } from '@/utils/load3d';
import { buildScene } from '../utils/sceneBuilder';
import { tagToProject } from '@/utils/projectAssetsClient';
import { FLOOR_TO_FLOOR_MM, PLINTH_HEIGHT_MM, mainDoorCentreM } from '../utils/buildingModel';
import { Smartphone, RotateCcw, ZoomIn, ZoomOut, Maximize, Info, ShoppingCart } from 'lucide-react';

/**
 * ModelARView — the customer's own house (the same scene as Interactive 3D, exported to GLB in the
 * browser) in Google <model-viewer>, with AR (WebXR / Scene Viewer / Quick Look) and the material hotspot.
 */

// TypeScript declaration for model-viewer custom element
declare global {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string;
          alt?: string;
          ar?: boolean | string;
          'ar-modes'?: string;
          'camera-controls'?: boolean | string;
          'touch-action'?: string;
          'auto-rotate'?: boolean | string;
          'shadow-intensity'?: string;
          'shadow-softness'?: string;
          'environment-image'?: string;
          exposure?: string;
          'camera-orbit'?: string;
          'min-camera-orbit'?: string;
          'max-camera-orbit'?: string;
          'field-of-view'?: string;
          poster?: string;
          loading?: string;
          reveal?: string;
          'ar-scale'?: string;
          'ar-placement'?: string;
          'ios-src'?: string;
          'tone-mapping'?: string;
          ref?: React.Ref<HTMLElement>;
        },
        HTMLElement
      >;
    }
  }
}

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  structuralResult?: any;
}

/** Longest side of the plot in table-top AR, in metres. */
const TABLE_M = 1.5;

export const ModelARView: React.FC<Props> = ({ layout, requirements, structuralResult }) => {
  const studio = useEdition() === 'architect';
  const modelRef = useRef<HTMLElement>(null);
  const [arSupported, setArSupported] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [showQuotePanel, setShowQuotePanel] = useState(false);
  /** saved model addresses: 'table' (plot ~1.5 m across), 'life' (whole plot, real size), 'walk0', 'walk1'… (one floor, real size, for walking through) */
  const [srcs, setSrcs] = useState<Record<string, string | null>>({});
  const [arSize, setArSize] = useState<'table' | 'life' | 'walk'>('table');
  const [walkFloor, setWalkFloor] = useState(0);
  const [arMsg, setArMsg] = useState<string | null>(null);
  const tableScale = TABLE_M / Math.max(layout.plotWidthM, layout.plotDepthM, 1);
  const modelSrc = srcs[arSize === 'walk' ? `walk${walkFloor}` : arSize] ?? null;
  const [modelError, setModelError] = useState<string | null>(null);
  /** whether the model was saved where the phone's AR app can fetch it */
  const [arStatus, setArStatus] = useState<{ state: 'preparing' | 'ready' | 'failed'; detail?: string }>({ state: 'preparing' });

  // Build this design's GLB from the locked plan (same builder as Interactive 3D), in metres.
  useEffect(() => {
    let cancelled = false; const urls: string[] = [];
    const waitFor = <T,>(get: () => T | undefined, tries = 100) => new Promise<T>((resolve, reject) => {
      const tick = (n: number) => { const v = get(); if (v) resolve(v); else if (n <= 0) reject(new Error('timeout')); else setTimeout(() => tick(n - 1), 100); };
      tick(tries);
    });
    const loadScript = (src: string) => new Promise<void>((resolve, reject) => {
      const el = document.createElement('script'); el.src = src; el.onload = () => resolve(); el.onerror = () => reject(new Error('load failed')); document.head.appendChild(el);
    });
    void loadModelViewer().catch((e) => console.error(e));
    (async () => {
      try {
        setSrcs({}); setModelError(null); setIsLoaded(false); setArStatus({ state: 'preparing' });
        const THREE = await loadThree();
        if (!THREE.GLTFExporter) await loadScript('/vendor/three-0.128.0/GLTFExporter.js');
        const toGlb = (obj: any) => new Promise<ArrayBuffer>((resolve, reject) => { try { new THREE.GLTFExporter().parse(obj, resolve, { binary: true, onlyVisible: true }); } catch (e) { reject(e); } });
        const clean = (scene: any, extra?: (o: any) => boolean) => {
          // AR needs the house only: no on-screen labels, scene lights, dimension lines or the oversized lawn
          const drop: any[] = [];
          scene.traverse((o: any) => {
            if (o.isSprite || o.isLight || o.isLine) drop.push(o);
            else if (o.isMesh && o.geometry?.type === 'PlaneGeometry' && (o.geometry.parameters?.width ?? 0) > layout.plotWidthM * 2) drop.push(o);
            else if (o.isMesh && extra?.(o)) drop.push(o);
          });
          drop.forEach((o) => o.parent?.remove(o));
        };
        // the whole plot at a given scale (AR apps place the model at its own size)
        const exportAt = async (scale: number): Promise<ArrayBuffer> => {
          const scene = new THREE.Scene();
          buildScene(scene, layout, requirements, { showFloor: 'all', cutaway: false });
          clean(scene);
          const root = new THREE.Group(); root.scale.setScalar(scale);
          [...scene.children].forEach((ch: any) => root.add(ch));
          const out = new THREE.Scene(); out.add(root);
          return toGlb(out);
        };
        /**
         * One floor at real size for walking through: finished floor level at the real ground, doors open,
         * no roof, garden or compound wall; turned so the front faces you, with the main door at the
         * point you tap (AR apps place the model's centre there, so the model is padded to centre on the door).
         */
        const exportWalk = async (floor: number): Promise<ArrayBuffer> => {
          const scene = new THREE.Scene();
          buildScene(scene, layout, requirements, { showFloor: floor, cutaway: false });
          const bx0 = layout.setbacks.left, bz0 = layout.setbacks.front, bx1 = bx0 + layout.buildableWidthM, bz1 = bz0 + layout.buildableDepthM;
          const ffl = (PLINTH_HEIGHT_MM + floor * FLOOR_TO_FLOOR_MM) / 1000;
          const box = new THREE.Box3();
          clean(scene, (o: any) => {
            if (o.userData.passable) return true; // doorways open
            box.setFromObject(o);
            if (box.max.y < ffl - 0.2) return true; // plinth / anything below this floor
            if (box.min.y > ffl + FLOOR_TO_FLOOR_MM / 1000 - 0.1) return true; // facade bands of the storeys above
            const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
            return cx < bx0 - 0.3 || cx > bx1 + 0.3 || cz < bz0 - 0.3 || cz > bz1 + 0.3; // garden, trees, porch, compound wall
          });
          // AR apps stand the model's lowest point on your floor: trim the plinth, slab and column stubs below this floor
          const below: any[] = [];
          scene.traverse((o: any) => {
            if (!o.isMesh) return;
            box.setFromObject(o);
            if (box.min.y >= ffl - 0.01) return;
            const p = o.geometry?.parameters;
            if (box.max.y <= ffl + 0.02 || o.geometry?.type !== 'BoxGeometry' || !p || o.parent !== scene) { below.push(o); return; }
            const h = box.max.y - ffl; // keep the part above the floor
            o.geometry.dispose(); o.geometry = new THREE.BoxGeometry(p.width, h, p.depth); o.position.y = ffl + h / 2;
          });
          below.forEach((o) => o.parent?.remove(o));
          const doorX = bx0 + (floor === 0 ? (mainDoorCentreM(layout) ?? layout.buildableWidthM / 2) : layout.buildableWidthM / 2);
          const inner = new THREE.Group(); inner.position.set(-doorX, -ffl, -bz0);
          [...scene.children].forEach((ch: any) => inner.add(ch));
          const root = new THREE.Group(); root.rotation.y = Math.PI; root.add(inner);
          const out = new THREE.Scene(); out.add(root);
          // invisible corner markers so the model's centre is the door (house behind it, front towards you)
          const half = Math.max(doorX - bx0, bx1 - doorX) + 0.05, depth = bz1 - bz0 + 0.05;
          const ghost = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
          for (const [x, z] of [[-half, depth], [half, depth], [-half, -depth], [half, -depth]]) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), ghost); m.position.set(x, 0.005, z); out.add(m);
          }
          return toGlb(out);
        };
        const save = async (glb: ArrayBuffer) => {
          const res = await fetch('/api/ar-model', { method: 'POST', headers: { 'Content-Type': 'model/gltf-binary' }, body: glb });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || typeof data.url !== 'string') throw new Error(`${data.error || 'Could not save the AR model'} (${res.status}, ${(glb.byteLength / 1048576).toFixed(1)} MB)`);
          return new URL(data.url, window.location.origin).toString();
        };
        const table = await exportAt(tableScale);
        if (cancelled) return;
        // show it straight away from memory; then save it so the phone's AR app (Scene Viewer / Quick Look) can fetch it
        const mem = URL.createObjectURL(new Blob([table], { type: 'model/gltf-binary' })); urls.push(mem);
        setSrcs({ table: mem });
        try {
          const next: Record<string, string> = { table: await save(table) };
          setSrcs({ ...next });
          for (const fl of layout.floors) {
            next[`walk${fl.floor}`] = await save(await exportWalk(fl.floor));
            if (cancelled) return;
            setSrcs({ ...next });
          }
          next.life = await save(await exportAt(1));
          if (cancelled) return;
          setSrcs({ ...next }); setArStatus({ state: 'ready' });
          // file the AR models under the project
          const titles: Record<string, string> = { table: 'AR table-top model', life: 'AR whole plot (life size)' };
          tagToProject(...Object.entries(next).map(([slot, url]) => ({ kind: 'ar_model' as const, key: slot, url: new URL(url).pathname,
            title: titles[slot] ?? `AR walk-through (life size) — ${layout.floors.find(f => `walk${f.floor}` === slot)?.floorLabel ?? slot}` })));
        } catch (e: any) { if (!cancelled) setArStatus({ state: 'failed', detail: e?.message || 'network error' }); } // in-browser AR (WebXR) still works with the in-memory model
      } catch {
        if (!cancelled) setModelError('The 3D model for AR could not be prepared on this device. Interactive 3D still shows your house.');
      }
    })();
    return () => { cancelled = true; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [layout, requirements]);

  // Compute building stats for the quote panel
  // Use layout's authoritative computed values — single source of truth
  const numFloors = layout.numFloors || layout.floors.length;
  const buildW = layout.buildableWidthM;
  const buildD = layout.buildableDepthM;
  const builtUpPerFloor = layout.effectivePerFloorSqFt || Math.round(buildW * buildD * 10.764);
  const totalBuiltUp = layout.totalBuiltUpSqFt || Math.round(layout.builtUpAreaSqM * 10.764);

  // Material estimates — use structural engine data when available, fall back to area-based
  const cementBags = Math.round(totalBuiltUp * 0.4);
  const steelKg = structuralResult?.summary?.totalSteelKg
    ? Math.round(structuralResult.summary.totalSteelKg)
    : Math.round(totalBuiltUp * 4.5);
  const bricks = Math.round(totalBuiltUp * 8);
  const sandCFT = Math.round(totalBuiltUp * 1.25);
  const aggregateCFT = Math.round(totalBuiltUp * 0.85);

  useEffect(() => {
    const el = modelRef.current;
    if (!el) return;

    const handleLoad = () => {
      setIsLoaded(true);
      // no AR button on this phone/browser: say why instead of showing nothing
      if ((el as any).canActivateAR === false && /Android|iPhone|iPad/i.test(navigator.userAgent))
        setArMsg(/iPhone|iPad/i.test(navigator.userAgent)
          ? 'AR needs Safari on iPhone. Open neevv.in in Safari and try again.'
          : 'This phone cannot open AR. It needs Chrome and "Google Play Services for AR" (free on the Play Store).');
    };
    el.addEventListener('load', handleLoad);
    const handleAr = (e: any) => {
      const status = e?.detail?.status;
      if (status === 'failed') setArMsg('AR could not start on this phone. Check that "Google Play Services for AR" is installed and up to date, allow camera access, and try again in good light.');
      else if (status === 'session-started') setArMsg(null);
    };
    el.addEventListener('ar-status', handleAr);

    // Check AR support
    if ('xr' in navigator) {
      (navigator as any).xr?.isSessionSupported?.('immersive-ar')
        .then((supported: boolean) => setArSupported(supported))
        .catch(() => setArSupported(false));
    }

    return () => {
      el.removeEventListener('load', handleLoad);
      el.removeEventListener('ar-status', handleAr);
    };
  }, []);

  const handleHotspotClick = () => {
    setShowQuotePanel(!showQuotePanel);
  };

  return (
    <div className="relative w-full h-full min-h-[500px] bg-gradient-to-b from-gray-50 to-gray-100 rounded-xl overflow-hidden border border-gray-200">
      {/* Header */}
      <div className={`absolute top-3 left-3 z-20 flex items-center gap-2 ${studio ? 'hidden' : ''}`}>
        <div className="bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 shadow-sm border border-gray-200">
          <span className="text-xs font-bold text-[var(--studio-action,#4f6f52)]">
            AR Model — your {requirements.plotWidthFt}′ × {requirements.plotDepthFt}′ design
          </span>
        </div>
        {arSupported && (
          <div className="bg-green-100 text-green-700 text-xs font-semibold px-2 py-1 rounded-full flex items-center gap-1">
            <Smartphone size={12} />
            AR Ready
          </div>
        )}
      </div>

      {/* Phone AR status: the phone's AR app loads the saved model, not the in-browser preview */}
      <div className={`absolute left-3 right-3 z-20 flex flex-col gap-1 pointer-events-none ${studio ? 'top-3' : 'top-12'}`}>
        <span className={`self-start text-[11px] font-semibold px-2 py-1 rounded-full ${arStatus.state === 'ready' ? 'bg-green-100 text-green-800' : arStatus.state === 'failed' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-600'}`}>
          {arStatus.state === 'ready' ? 'Phone AR ready' : arStatus.state === 'failed' ? `Phone AR not available: ${arStatus.detail}` : 'Preparing phone AR…'}
        </span>
        <span className="self-start text-[11px] text-gray-600 bg-white/80 rounded px-2 py-0.5">This is a 3D preview. On your phone, tap <b>View in Your Space</b>, slowly move the phone over the floor until the house appears, then tap to place it.</span>
        <div className="self-start flex gap-1 pointer-events-auto">
          <button onClick={() => setArSize('table')} className={`text-[11px] px-2 py-1 rounded-full border ${arSize === 'table' ? 'bg-[var(--studio-action,#4f6f52)] text-white border-[var(--studio-action,#4f6f52)]' : 'bg-white/90 text-gray-700 border-gray-300'}`}>Table-top model</button>
          <button onClick={() => setArSize('walk')} disabled={!srcs.walk0} className={`text-[11px] px-2 py-1 rounded-full border disabled:opacity-50 ${arSize === 'walk' ? 'bg-[var(--studio-action,#4f6f52)] text-white border-[var(--studio-action,#4f6f52)]' : 'bg-white/90 text-gray-700 border-gray-300'}`}>Walk through (life size)</button>
          <button onClick={() => setArSize('life')} disabled={!srcs.life} className={`text-[11px] px-2 py-1 rounded-full border disabled:opacity-50 ${arSize === 'life' ? 'bg-[var(--studio-action,#4f6f52)] text-white border-[var(--studio-action,#4f6f52)]' : 'bg-white/90 text-gray-700 border-gray-300'}`}>Whole plot (life size)</button>
        </div>
        {arSize === 'walk' && layout.floors.length > 1 && (
          <div className="self-start flex gap-1 pointer-events-auto">
            {layout.floors.map(fl => (
              <button key={fl.floor} onClick={() => setWalkFloor(fl.floor)} disabled={!srcs[`walk${fl.floor}`]}
                className={`text-[11px] px-2 py-1 rounded-full border disabled:opacity-50 ${walkFloor === fl.floor ? 'bg-amber-600 text-white border-amber-600' : 'bg-white/90 text-gray-700 border-gray-300'}`}>{fl.floorLabel}</button>
            ))}
          </div>
        )}
        {arSize === 'walk' && <span className="self-start text-[11px] text-amber-900 bg-amber-50 rounded px-2 py-1 max-w-md">Walk-through: stand where your front door will be, facing into the plot (an open space of about {layout.buildableWidthM.toFixed(0)} m × {layout.buildableDepthM.toFixed(0)} m). Tap View in Your Space, point at the ground and tap — the front door appears there and the house behind it, at real size. Walk in through the doors.</span>}
        {arSize === 'life' && <span className="self-start text-[11px] text-amber-800 bg-amber-50 rounded px-2 py-0.5">Whole plot at real size ({layout.plotWidthM.toFixed(0)} m × {layout.plotDepthM.toFixed(0)} m): use it on the open plot.</span>}
        {arMsg && <span className="self-start text-[11px] text-red-800 bg-red-50 rounded px-2 py-1 max-w-md">{arMsg}</span>}
      </div>

      {/* Loading overlay */}
      {modelError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/90 p-6 text-center text-sm text-gray-700">{modelError}</div>
      )}
      {!isLoaded && !modelError && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm">
          <div className="animate-spin rounded-full h-10 w-10 border-4 border-[var(--studio-action,#4f6f52)] border-t-transparent" />
          <p className="mt-3 text-sm text-gray-600 font-medium">Loading 3D Model...</p>
        </div>
      )}

      {/* model-viewer */}
      <model-viewer
        ref={modelRef}
        src={modelSrc ?? undefined}
        alt={`Your ${requirements.plotWidthFt}×${requirements.plotDepthFt} ft design — neevv`}
        ar
        ar-modes="webxr scene-viewer quick-look"
        ar-scale={arSize === 'table' ? 'auto' : 'fixed'}
        ar-placement="floor"
        camera-controls
        touch-action="pan-y"
        auto-rotate
        shadow-intensity="1.2"
        shadow-softness="0.8"
        exposure="1.0"
        camera-orbit="-35deg 65deg auto"
        field-of-view="30deg"
        loading="eager"
        style={{ width: '100%', height: '100%', minHeight: '500px' }}
      >
        {/* AR button custom styling */}
        <button
          slot="ar-button"
          className="absolute bottom-20 left-1/2 -translate-x-1/2 bg-[var(--studio-action,#4f6f52)] text-white px-6 py-3 rounded-full font-bold text-sm shadow-lg hover:bg-[var(--studio-action-dark,#3d5840)] transition-colors flex items-center gap-2 z-30"
        >
          <Smartphone size={16} />
          View in Your Space (AR)
        </button>

        {arSize !== 'walk' && !studio && (<>
        {/* Hotspot — Front Pillar: "Get Quote for Cement and all materials" */}
        <button
          className="hotspot"
          slot="hotspot-pillar-quote"
          data-position={(() => { const k = arSize === 'life' ? 1 : tableScale; return `${(k * layout.plotWidthM / 2).toFixed(3)}m ${(k * (0.45 + Math.max(1, numFloors) * 3 + 0.4)).toFixed(3)}m ${(k * (layout.setbacks?.front ?? 1.5)).toFixed(3)}m`; })()}
          data-normal="0 0 -1"
          data-visibility-attribute="visible"
          onClick={handleHotspotClick}
          style={{
            background: showQuotePanel ? '#4f6f52' : '#ff6b35',
            color: 'white',
            border: '3px solid white',
            borderRadius: '50%',
            width: '44px',
            height: '44px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            transition: 'all 0.3s ease',
            fontSize: '18px',
            fontWeight: 'bold',
            animation: 'pulse 2s infinite',
          }}
          title="Get Quote for Cement and all materials"
        >
          <ShoppingCart size={20} />
        </button>

        {/* Hotspot annotation label */}
        <div
          className="hotspot-label"
          slot="hotspot-pillar-quote"
          style={{
            background: showQuotePanel ? '#4f6f52' : '#ff6b35',
            color: 'white',
            borderRadius: '8px',
            padding: '6px 12px',
            fontSize: '11px',
            fontWeight: '700',
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            marginTop: '8px',
            letterSpacing: '0.3px',
          }}
        >
          Get Quote for Cement &amp; all materials
        </div>

        </>)}

        {/* Poster placeholder during load */}
        <div slot="poster" className="flex items-center justify-center w-full h-full bg-gray-100">
          <div className="text-center">
            {!studio && <div className="animate-pulse text-4xl mb-2">\uD83C\uDFE0</div>}
            <p className="text-sm text-gray-500">Preparing 3D Model...</p>
          </div>
        </div>
      </model-viewer>

      {/* Material Quote Panel (slides in when hotspot clicked) */}
      {showQuotePanel && (
        <div className="absolute right-3 top-14 z-30 bg-white rounded-xl shadow-2xl border border-gray-200 p-4 w-72" style={{ animation: 'slideIn 0.3s ease-out' }}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-[var(--studio-action,#4f6f52)] text-sm flex items-center gap-1">
              <ShoppingCart size={14} />
              Material Estimate
            </h3>
            <button
              onClick={() => setShowQuotePanel(false)}
              className="text-gray-400 hover:text-gray-600 text-lg leading-none"
            >
              ×
            </button>
          </div>

          <div className="text-xs text-gray-500 mb-3 pb-2 border-b border-gray-100">
            {requirements.plotWidthFt}′ × {requirements.plotDepthFt}′ | {totalBuiltUp} sq.ft | {numFloors} Floor(s)
          </div>

          <div className="space-y-2">
            <QuoteRow label="Cement (OPC 53)" qty={`${cementBags} bags`} rate="₹380/bag" total={`₹${(cementBags * 380).toLocaleString('en-IN')}`} />
            <QuoteRow label="Steel (Fe500D)" qty={`${steelKg} kg`} rate="₹72/kg" total={`₹${(steelKg * 72).toLocaleString('en-IN')}`} />
            <QuoteRow label="Bricks (Fly Ash)" qty={`${bricks} nos`} rate="₹7/brick" total={`₹${(bricks * 7).toLocaleString('en-IN')}`} />
            <QuoteRow label="River Sand" qty={`${sandCFT} CFT`} rate="₹55/CFT" total={`₹${(sandCFT * 55).toLocaleString('en-IN')}`} />
            <QuoteRow label="20mm Aggregate" qty={`${aggregateCFT} CFT`} rate="₹38/CFT" total={`₹${(aggregateCFT * 38).toLocaleString('en-IN')}`} />
          </div>

          <div className="mt-3 pt-2 border-t border-gray-200">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-gray-800">Estimated Total</span>
              <span className="font-bold text-[var(--studio-action,#4f6f52)] text-sm">
                ₹{(
                  cementBags * 380 +
                  steelKg * 72 +
                  bricks * 7 +
                  sandCFT * 55 +
                  aggregateCFT * 38
                ).toLocaleString('en-IN')}
              </span>
            </div>
            <p className="text-[10px] text-gray-400 mt-1">*Includes 3% site wastage buffer. Rates are indicative.</p>
          </div>

        </div>
      )}

      {/* Bottom info bar */}
      <div className="absolute bottom-3 left-3 z-20 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-2 shadow-sm border border-gray-200">
        <div className="flex items-center gap-3 text-xs text-gray-600">
          <span className="flex items-center gap-1">
            <Info size={11} />
            {studio ? 'Drag to turn, pinch to zoom' : 'Drag to rotate • Pinch to zoom • Tap hotspot for quote'}
          </span>
        </div>
      </div>

      {/* CSS for pulse animation */}
      <style jsx>{`
        @keyframes pulse {
          0%, 100% { transform: scale(1); box-shadow: 0 4px 12px rgba(0,0,0,0.3); }
          50% { transform: scale(1.1); box-shadow: 0 6px 20px rgba(255,107,53,0.5); }
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </div>
  );
};

/** Single row in the material quote panel */
const QuoteRow: React.FC<{
  label: string;
  qty: string;
  rate: string;
  total: string;
}> = ({ label, qty, rate, total }) => (
  <div className="flex items-center justify-between py-1 border-b border-gray-50">
    <div>
      <div className="font-semibold text-gray-800 text-xs">{label}</div>
      <div className="text-[10px] text-gray-400">{qty} @ {rate}</div>
    </div>
    <div className="font-bold text-xs text-gray-700">{total}</div>
  </div>
);
