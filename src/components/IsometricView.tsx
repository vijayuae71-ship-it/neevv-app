'use client';

import { downloadBlenderPackage } from '@/utils/blenderExport';
import { clearSizeMm } from '../utils/buildingModel';
import React, { useRef, useEffect, useState } from 'react';
import { Layout, ProjectRequirements } from '../types';
import { buildScene } from '../utils/sceneBuilder';
import { AIRenderView } from './AIRenderView';
import { ModelARView } from './ModelARView';
import { PlanSketch } from './PlanSketch';
import { WalkThrough } from './WalkThrough';
import { ProfessionalExport } from './ProfessionalExport';
import { useEdition } from '@/hooks/useEdition';
import { planChecks } from '../utils/studioWords';
import { FrameAction } from './StudioFrame';
import { ScreenTitle, Tabs } from './StudioFields';
import { Block, Facts, Fold } from './StudioTables';
import { Box, Sparkles, Ruler, Smartphone, LayoutGrid, Footprints, Download } from 'lucide-react';

/** Floating dimension info panel */
const DimensionPanel: React.FC<{ layout: Layout; requirements: ProjectRequirements; structuralResult?: any }> = ({ layout, requirements, structuralResult }) => {
  // Use layout's authoritative computed values — single source of truth
    const setbacks = layout.setbacks;
  const buildW = layout.buildableWidthM;
  const buildD = layout.buildableDepthM;
  const numFloors = requirements?.floors?.length || 1;
  const builtUpPerFloor = layout.effectivePerFloorSqFt || Math.round((layout.builtUpAreaSqM / numFloors) * 10.764);
  const totalBuiltUp = layout.totalBuiltUpSqFt || Math.round(layout.builtUpAreaSqM * 10.764);
  const totalHeight = numFloors * 3;
  const slabThicknessMm = structuralResult?.slabs?.[0]?.thicknessMm ?? 150;
  const concreteGrade = structuralResult?.parameters?.concreteGrade ?? 'M25';

  return (
    <div className="absolute bottom-3 right-3 bg-white/90 backdrop-blur-sm rounded-lg shadow-lg p-3 text-xs z-10 border border-gray-200" style={{ maxWidth: '220px' }}>
      <div className="flex items-center gap-1 font-bold text-blue-600 mb-1.5 border-b border-gray-200 pb-1">
        <Ruler size={12} />
        <span>KEY DIMENSIONS</span>
      </div>
      <div className="space-y-1 font-mono text-gray-900/80">
        <div className="flex justify-between"><span>Plot:</span><span className="font-semibold">{requirements.plotWidthFt}' × {requirements.plotDepthFt}'</span></div>
        <div className="flex justify-between"><span>Building:</span><span className="font-semibold">{buildW.toFixed(1)}m × {buildD.toFixed(1)}m</span></div>
        <div className="flex justify-between"><span>Height:</span><span className="font-semibold">{totalHeight}m ({numFloors}F)</span></div>
        <div className="flex justify-between"><span>Floor Ht:</span><span className="font-semibold">3000mm</span></div>
        <div className="flex justify-between"><span>Slab:</span><span className="font-semibold">{slabThicknessMm}mm RCC ({concreteGrade})</span></div>
        <div className="flex justify-between"><span>Walls:</span><span className="font-semibold">230mm</span></div>
        <div className="flex justify-between"><span>Built-up/F:</span><span className="font-semibold">{builtUpPerFloor} sq.ft</span></div>
        <div className="flex justify-between"><span>Total:</span><span className="font-semibold text-blue-600">{totalBuiltUp} sq.ft</span></div>
        <div className="border-t border-gray-200 pt-1 mt-1">
          <div className="flex justify-between"><span>Setback F:</span><span>{setbacks.front}m</span></div>
          <div className="flex justify-between"><span>Setback S:</span><span>{setbacks.left}m / {setbacks.right}m</span></div>
          <div className="flex justify-between"><span>Setback R:</span><span>{setbacks.rear}m</span></div>
        </div>
      </div>
    </div>
  );
};

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  structuralResult?: any;
  /** neevv studio: the project cost, and where the main button goes */
  cost?: string;
  onDrawings?: () => void;
}

/** The rooms' colours in the model. */
const ROOM_COLOURS = [
  { label: 'Bedroom', color: '#D4885C' }, { label: 'Hall', color: '#E8CC78' }, { label: 'Kitchen', color: '#7BC87B' }, { label: 'Toilet', color: '#68B8D8' },
  { label: 'Balcony', color: '#E0A060' }, { label: 'Stairs', color: '#909090' }, { label: 'Parking', color: '#606060' },
];
/** From outside, the room names and sizes only float in front of the walls; they show once a floor is opened. */
const hideTags = (scene: any) => scene.traverse((o: any) => { if (o.isSprite || o.type === 'Line') o.visible = false; });
type ViewMode = 'plan' | '3d' | 'walk' | 'ai' | 'ar';

export const IsometricView: React.FC<Props> = ({ layout, requirements, structuralResult, cost, onDrawings }) => {
  const studio = useEdition() === 'architect';
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<any>(null);
  const sceneRef = useRef<any>(null);
  const cameraRef = useRef<any>(null);
  const controlsRef = useRef<any>(null);
  const animFrameRef = useRef<number>(0);

  const [showFloor, setShowFloor] = useState<number | 'all'>('all');
  const [cutaway, setCutaway] = useState(false);
  const [showDimensions, setShowDimensions] = useState(() => typeof window === 'undefined' || window.innerWidth >= 640); // on phones the panel would cover the house
  const [picked, setViewMode] = useState<ViewMode | null>(null); // the edition is known only after the first render
  const viewMode: ViewMode = picked ?? (layout.plannerVersion && !studio ? 'plan' : '3d');

  // Setup scene once on mount / layout change
  useEffect(() => {
    if (viewMode !== '3d') return;

    // Wait for THREE and OrbitControls to be available (CDN scripts may still be loading) (CDN scripts may still be loading)
    const waitForThree = () => {
      return new Promise<any>((resolve, reject) => {
        let attempts = 0;
        const check = () => {
          const T = (window as any).THREE;
          if (T && T.OrbitControls) {
            resolve(T);
          } else if (++attempts >= 100) {
            reject(new Error('Three.js failed to load'));
          } else {
            setTimeout(check, 100);
          }
        };
        check();
      });
    };

    let cancelled = false;
    waitForThree().then((THREE) => {
      if (cancelled || !containerRef.current) return;
      initScene(THREE);
    });

    return () => { cancelled = true; cleanup(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, viewMode]);

  const cleanup = () => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (controlsRef.current) { try { controlsRef.current.dispose(); } catch {} }
    if (rendererRef.current && containerRef.current) {
      // Remove resize listener
      const onResize = (containerRef.current as any).__onResize;
      if (onResize) window.removeEventListener('resize', onResize);
      try { containerRef.current.removeChild(rendererRef.current.domElement); } catch {}
      rendererRef.current.dispose();
    }
    controlsRef.current = null;
    rendererRef.current = null;
    sceneRef.current = null;
    cameraRef.current = null;
  };

  const initScene = (THREE: any) => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    // Scene
    const scene = new THREE.Scene();
    const sky = studio ? '#fcfcfa' : '#E8F0F8'; // studio: the model stands on the page's own paper
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, 50, 100);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    // Step back until every corner of the plot and roof is in view, whatever the shape of the screen
    const houseH = (layout.numFloors ?? layout.floors.length) * 3 + 2.5;
    const target = new THREE.Vector3(layout.plotWidthM / 2, houseH * 0.4, layout.plotDepthM / 2);
    const fitHouse = () => {
      const back = new THREE.Vector3(0.8, 0.6, 0.8).normalize();
      const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
      const up = back.clone().cross(right);
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const tanH = tanV * camera.aspect;
      let dist = 0;
      for (const x of [0, layout.plotWidthM]) for (const y of [0, houseH]) for (const z of [0, layout.plotDepthM]) {
        const p = new THREE.Vector3(x, y, z).sub(target);
        dist = Math.max(dist, p.dot(back) + Math.max(Math.abs(p.dot(right)) / tanH, Math.abs(p.dot(up)) / tanV));
      }
      dist *= 1.04;
      camera.position.copy(target).addScaledVector(back, dist);
      camera.far = Math.max(200, dist * 4);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      scene.fog.near = Math.max(50, dist * 1.6);
      scene.fog.far = Math.max(100, dist * 3.2);
    };
    fitHouse();
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Controls
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.update();
    controlsRef.current = controls;
    let touched = false; // once the person turns the model, a resize must not move it
    controls.addEventListener('start', () => { touched = true; });

    // Build scene
    buildScene(scene, layout, requirements, { showFloor: 'all', cutaway: false });
    if (studio) hideTags(scene);

    // Animation loop
    function animate() {
      animFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    // Resize handler
    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      if (touched) camera.updateProjectionMatrix(); else fitHouse();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Store resize handler ref for cleanup
    (containerRef.current as any).__onResize = onResize;
  };

  // Rebuild scene when options change
  useEffect(() => {
    if (viewMode !== '3d' || !sceneRef.current) return;
    const scene = sceneRef.current;
    while (scene.children.length > 0) {
      const child = scene.children[0];
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m: any) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
      scene.remove(child);
    }
    buildScene(scene, layout, requirements, { showFloor, cutaway });
    if (studio && showFloor === 'all' && !cutaway) hideTags(scene);
  }, [showFloor, cutaway, layout, requirements, viewMode]);

  // Floor labels for toggle
  const floorLabels = layout.floors.map(f => ({ floor: f.floor, label: f.floorLabel }));

  if (studio) {
    const views: { value: ViewMode; label: string }[] = [
      { value: '3d', label: '3D model' }, { value: 'walk', label: 'Walk inside' }, ...(layout.plannerVersion ? [{ value: 'plan' as const, label: 'Floor plans' }] : []),
      { value: 'ai', label: 'AI picture' }, { value: 'ar', label: 'View on site (AR)' },
    ];
    const about: Record<ViewMode, string> = {
      plan: 'Room sizes are inside the walls, in mm. The drawings, the structure and the BOQ all follow this plan.',
      '3d': 'Drag to turn the model. Pinch or scroll to zoom.',
      walk: 'Use the circle to walk and drag the screen to look around.',
      ai: 'A realistic picture of the outside. It shows the look only; the drawings are what you build from.',
      ar: 'Place the model on a table, or stand it on the plot at full size, through your phone camera.',
    };
    const floors = requirements?.floors?.length || 1, notes = planChecks(layout), all = [...notes.toLookAt, ...notes.toConfirm];
    return (
      <div className="pb-10 text-[17px] leading-normal">
        <FrameAction cost={cost} label="See the drawings" onClick={() => onDrawings?.()} />
        <ScreenTitle title={views.find((v) => v.value === viewMode)!.label}>{about[viewMode]}</ScreenTitle>
        <div className="border-b border-studio-ink px-4 py-2 md:px-7"><Tabs label="Ways to see the design" options={views} value={viewMode} onPick={setViewMode} /></div>

        {viewMode === 'plan' && (<>
          <div className="border-b border-studio-ink px-2 py-4 md:px-7"><PlanSketch layout={layout} facing={requirements.facing} sheet /></div>
          {layout.floors.map((f) => (
            <Block key={f.floor} title={`${f.floorLabel.charAt(0)}${f.floorLabel.slice(1).toLowerCase()} rooms`}>
              <Facts rows={f.rooms.filter((r) => !(r.type === 'puja' && /niche/i.test(r.name))).map((r) => { const c = clearSizeMm(r, f.rooms, layout.buildableWidthM, layout.buildableDepthM); return { label: r.name, value: <>{c.w} × {c.d}<span className="ml-4 inline-block w-[74px] font-normal text-studio-body">{Math.round(c.w * c.d * 10.764 / 1e6)} sq ft</span></> }; })} />
            </Block>
          ))}
          {all.length > 0 && <Fold title="Notes on this plan" note={`${all.length} ${all.length === 1 ? 'note' : 'notes'}, also on Checks`}><ul className="max-w-[72ch]">{all.map((x) => <li key={x} className="border-t border-studio-line py-2.5">{x}</li>)}</ul></Fold>}
          <Block title="Files">
            <ProfessionalExport layout={layout} />
            <button type="button" onClick={() => downloadBlenderPackage(layout).catch(() => alert('Could not prepare the Blender files. Please try again.'))} className="mt-3 min-h-11 text-left font-semibold underline underline-offset-4 hover:text-studio-brand">Download for Blender</button>
            <p className="max-w-[72ch] text-[15px] text-studio-body">For your own renders: the plan, a script that builds the model in Blender, and a guide.</p>
          </Block>
        </>)}

        {viewMode === '3d' && (<>
          <div className="flex flex-wrap items-center gap-x-10 border-b border-studio-line px-4 py-1.5 md:px-7">
            <Tabs label="Floors to show" options={[{ value: 'all' as number | 'all', label: 'Whole house' }, ...floorLabels.map((f) => ({ value: f.floor as number | 'all', label: f.label.charAt(0) + f.label.slice(1).toLowerCase() }))]} value={showFloor} onPick={setShowFloor} />
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5"><input type="checkbox" checked={cutaway} onChange={(e) => setCutaway(e.target.checked)} className="h-5 w-5 accent-[var(--color-studio-brand)]" />Cut the front away</label>
          </div>
          <div ref={containerRef} role="img" aria-label="3D model of the house" className="relative h-[58dvh] min-h-[340px] overflow-hidden border-b border-studio-ink" />
          <Block title="Main sizes">
            <Facts rows={[
              { label: 'Plot', value: `${requirements.plotWidthFt} × ${requirements.plotDepthFt} ft` },
              { label: 'House', value: `${layout.buildableWidthM.toFixed(1)} × ${layout.buildableDepthM.toFixed(1)} m` },
              { label: 'Height', value: `${floors * 3} m`, note: `${floors} ${floors === 1 ? 'floor' : 'floors'} of 3 m, without the plinth and parapet` },
              { label: 'Built-up area', value: `${(layout.totalBuiltUpSqFt || Math.round(layout.builtUpAreaSqM * 10.764)).toLocaleString('en-IN')} sq ft` },
              { label: 'Setbacks', value: `Front ${layout.setbacks.front} m, rear ${layout.setbacks.rear} m`, note: `Sides ${layout.setbacks.left} m and ${layout.setbacks.right} m` },
            ]} />
          </Block>
          {(cutaway || showFloor !== 'all') && <Block title="Room colours"><ul className="flex flex-wrap gap-x-6 gap-y-2">{ROOM_COLOURS.map((c) => <li key={c.label} className="flex items-center gap-2"><span aria-hidden className="h-4 w-4 border border-studio-ink" style={{ backgroundColor: c.color }} />{c.label}</li>)}</ul></Block>}
        </>)}

        {viewMode === 'walk' && <div className="studio-plain h-[56dvh] min-h-[400px] md:h-[72dvh] border-b border-studio-ink"><WalkThrough layout={layout} requirements={requirements} /></div>}
        {viewMode === 'ai' && <AIRenderView layout={layout} requirements={requirements} />}
        {viewMode === 'ar' && <div className="studio-plain h-[68dvh] min-h-[520px] md:min-h-[620px]"><ModelARView layout={layout} requirements={requirements} /></div>}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Mode Toggle Tabs */}
      <div className="flex items-center gap-1 mb-2 flex-wrap">
        {layout.plannerVersion && (
          <button
            className={`btn btn-sm gap-1 ${viewMode === 'plan' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setViewMode('plan')}
          >
            <LayoutGrid size={14} />
            Floor Plan
          </button>
        )}
        <button
          className={`btn btn-sm gap-1 ${viewMode === '3d' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setViewMode('3d')}
        >
          <Box size={14} />
          Interactive 3D
        </button>
        <button
          className={`btn btn-sm gap-1 ${viewMode === 'walk' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setViewMode('walk')}
        >
          <Footprints size={14} />
          Walk Inside
        </button>
        <button
          className={`btn btn-sm gap-1 ${viewMode === 'ai' ? 'btn-secondary' : 'btn-ghost'}`}
          onClick={() => setViewMode('ai')}
        >
          <Sparkles size={14} />
          AI Photorealistic Render
        </button>
        <button
          className={`btn btn-sm gap-1 ${viewMode === 'ar' ? 'btn-accent' : 'btn-ghost'}`}
          onClick={() => setViewMode('ar')}
        >
          <Smartphone size={14} />
          AR Model
        </button>
        <button
          className="btn btn-sm gap-1 btn-outline"
          onClick={() => downloadBlenderPackage(layout).catch(() => alert('Could not prepare the Blender package. Please try again.'))}
          title="Download a Blender package: your plan as house.json, a script that builds and renders a walk-through, and a README"
        >
          <Download size={14} />
          Download for Blender
        </button>
      </div>

      {viewMode === 'plan' && layout.plannerVersion ? (
        <div className="flex-1 overflow-auto space-y-3">
          <div className="bg-white border border-gray-200 rounded-lg p-2">
            <PlanSketch layout={layout} facing={requirements.facing} sheet />
          </div>
          <ProfessionalExport layout={layout} />
          <div className="text-[11px] text-gray-500 px-1">
            Locked plan — room sizes are clear sizes inside the walls, in mm. Every drawing, the structure, BBS and BOQ are derived from this plan.
            {layout.parkingNote ? ` ${layout.parkingNote}.` : ''}
          </div>
          <div className="overflow-x-auto bg-white border border-gray-200 rounded-lg">
            <table className="table table-xs">
              <thead><tr><th>Floor</th><th>Room</th><th className="text-right">Size (mm)</th><th className="text-right">Area (sqft)</th></tr></thead>
              <tbody>
                {layout.floors.flatMap(f => f.rooms.filter(r => !(r.type === 'puja' && /niche/i.test(r.name))).map(r => { const c = clearSizeMm(r, f.rooms, layout.buildableWidthM, layout.buildableDepthM); return (
                  <tr key={r.id}>
                    <td>{f.floorLabel}</td>
                    <td>{r.name}</td>
                    <td className="text-right font-mono">{c.w} × {c.d}</td>
                    <td className="text-right font-mono">{Math.round(c.w * c.d * 10.764 / 1e6)}</td>
                  </tr>
                ); }))}
              </tbody>
            </table>
          </div>
          {(layout.plannerChecks ?? []).some(c => c.status === 'WARNING' || c.status === 'UNVERIFIED') && (
            <details className="text-[11px] text-gray-600 bg-gray-50 rounded-lg p-2">
              <summary className="cursor-pointer font-medium">Architect&apos;s notes &amp; assumptions</summary>
              <ul className="list-disc pl-4 mt-1 space-y-0.5">
                {studio ? [...planChecks(layout).toLookAt, ...planChecks(layout).toConfirm].map((x) => <li key={x}>{x}</li>) : (layout.plannerChecks ?? []).filter(c => c.status === 'WARNING' || c.status === 'UNVERIFIED').map((c, i) => (
                  <li key={i}><span className="font-medium">{c.status === 'UNVERIFIED' ? 'To confirm locally' : 'Note'}:</span> {c.item} — {c.detail}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ) : viewMode === '3d' ? (
        <>
          {/* 3D Toolbar */}
          <div className="flex items-center gap-2 p-2 bg-gray-100 rounded-lg mb-2 flex-wrap">
            <span className="text-sm font-semibold text-gray-700">Floor:</span>
            <button
              className={`btn btn-xs ${showFloor === 'all' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setShowFloor('all')}
            >
              All
            </button>
            {floorLabels.map(f => (
              <button
                key={f.floor}
                className={`btn btn-xs ${showFloor === f.floor ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setShowFloor(f.floor)}
              >
                {f.label}
              </button>
            ))}
            <div className="divider divider-horizontal mx-1" />
            <label className="flex items-center gap-1 cursor-pointer">
              <span className="text-xs text-gray-700">Cutaway</span>
              <input
                type="checkbox"
                className="toggle toggle-xs toggle-primary"
                checked={cutaway}
                onChange={e => setCutaway(e.target.checked)}
              />
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <span className="text-xs text-gray-700">Dimensions</span>
              <input
                type="checkbox"
                className="toggle toggle-xs toggle-secondary"
                checked={showDimensions}
                onChange={e => setShowDimensions(e.target.checked)}
              />
            </label>
            <div className="flex-1" />
            <span className="text-xs text-gray-500">Drag to turn • Pinch or scroll to zoom</span>
          </div>
          {/* 3D Canvas Container */}
          <div
            ref={containerRef}
            className="flex-1 rounded-lg overflow-hidden bg-gray-200 min-h-0 relative"
            style={{ minHeight: '400px' }}
          >
            {showDimensions && <DimensionPanel layout={layout} requirements={requirements} structuralResult={structuralResult} />}
          </div>
          {/* Legend */}
          <div className="flex flex-wrap gap-2 mt-2 p-2 bg-gray-100 rounded-lg">
            {[
              { label: 'Bedroom', color: '#D4885C' },
              { label: 'Hall/Living', color: '#E8CC78' },
              { label: 'Kitchen', color: '#7BC87B' },
              { label: 'Toilet', color: '#68B8D8' },
              { label: 'Balcony', color: '#E0A060' },
              { label: 'Staircase', color: '#909090' },
              { label: 'Parking', color: '#606060' },
            ].map(item => (
              <div key={item.label} className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: item.color }} />
                <span className="text-xs text-gray-700">{item.label}</span>
              </div>
            ))}
          </div>
        </>
      ) : viewMode === 'walk' ? (
        <div className="flex-1 min-h-0" style={{ minHeight: '460px' }}>
          <WalkThrough layout={layout} requirements={requirements} />
        </div>
      ) : viewMode === 'ai' ? (
        <AIRenderView layout={layout} requirements={requirements} />
      ) : (
        <ModelARView layout={layout} requirements={requirements} />
      )}
    </div>
  );
};
