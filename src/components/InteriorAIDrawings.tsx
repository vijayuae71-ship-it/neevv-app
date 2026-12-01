'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import type { Room, RoomInterior, InteriorMoodBoard, Layout } from '../types';
import { buildInteriorRoomPrompt, InteriorRenderType } from '../utils/interiorRenderPrompt';
import { STYLE_TEMPLATES } from '../utils/interiorTemplates';
import { Camera, RefreshCw, Download, AlertTriangle, Sparkles, Eye, ChevronRight, Pencil, X, ImagePlus } from 'lucide-react';
import { shrinkImage, fileToDataUri } from '@/utils/imageShrink';
import { SAMPLE_ITEMS, sampleItem, UNIT_LABEL } from '@/utils/sampleSpecs';
import { designId, loadRenders, saveRenders } from '@/utils/renderHistory';
import { useActiveProjectId } from '@/utils/activeProject';
import { fetchProjectAssets } from '@/utils/projectAssetsClient';
import { authFetch } from '@/utils/authFetch';

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const BRAND_GREEN = '#4f6f52';
const RENDER_TIMEOUT_MS = 45000;

const RENDER_TYPES: { key: RenderTypeKey; label: string; description: string }[] = [
  { key: 'plan', label: 'Plan View', description: 'Top-down furniture layout drawing' },
  { key: 'elevation', label: 'Elevation', description: 'Wall elevation with finishes & fixtures' },
  { key: 'render3d', label: '3D Render', description: 'Photorealistic perspective view' },
];

const ROOM_TYPE_LABELS: Record<string, string> = {
  master_bedroom: 'Master Bedroom',
  bedroom: 'Bedroom',
  hall: 'Living Room',
  kitchen: 'Kitchen',
  toilet: 'Bathroom',
  dining: 'Dining',
  puja: 'Puja Room',
  balcony: 'Balcony',
  study: 'Study Room',
  workstation_open: 'Open Workstations',
  cabin_manager: 'Manager Cabin',
  cabin_director: 'Director Cabin',
  cabin_md: 'MD Cabin',
  conference_small: 'Meeting Room',
  conference_large: 'Conference Room',
  board_room: 'Board Room',
  reception: 'Reception',
  waiting_lounge: 'Waiting Lounge',
  pantry: 'Pantry',
  cafeteria: 'Cafeteria',
  server_room: 'Server Room',
  break_room: 'Break Room',
  washroom_male: 'Washroom (Male)',
  washroom_female: 'Washroom (Female)',
  washroom_handicap: 'Washroom (Accessible)',
  electrical_room: 'Electrical Room',
  ahu_room: 'AHU Room',
};

const ALLOWED_TYPES = Object.keys(ROOM_TYPE_LABELS);

/* ------------------------------------------------------------------ */
/*  Edit Design — Room-type-aware options                              */
/* ------------------------------------------------------------------ */

interface EditCategory {
  label: string;
  key: string;
  options: string[];
}

const COLOR_THEMES: EditCategory = {
  label: 'Color Theme',
  key: 'color_theme',
  options: ['Warm Beige', 'Cool Gray', 'Bold Dark', 'Classic White', 'Earthy Terracotta'],
};

function getEditCategories(roomType: string): EditCategory[] {
  const categories: EditCategory[] = [];

  if (roomType === 'toilet') {
    categories.push(
      { label: 'WC Position', key: 'wc_position', options: ['Left', 'Right', 'Center'] },
      { label: 'WC Type', key: 'wc_type', options: ['Wall-hung', 'Floor-mount'] },
      { label: 'Basin', key: 'basin_type', options: ['Counter-top', 'Under-mount', 'Pedestal', 'Wall-hung'] },
      { label: 'Shower', key: 'shower_type', options: ['Rain shower', 'Handheld', 'Both', 'Rainfall panel'] },
      { label: 'Wall Tiles', key: 'wall_tiles', options: ['Ceramic', 'Vitrified', 'Marble', 'Natural Stone', 'Subway'] },
      { label: 'Floor Tiles', key: 'floor_tiles', options: ['Ceramic', 'Vitrified', 'Marble', 'Anti-skid Stone'] },
      { label: 'Tile Height', key: 'tile_height', options: ['Skirting (150mm)', 'Dado (900mm)', 'Half Wall (1200mm)', 'Full Height (2100mm)', 'Floor to Ceiling'] },
    );
  } else if (roomType === 'kitchen') {
    categories.push(
      { label: 'Countertop', key: 'countertop', options: ['Granite', 'Quartz', 'Marble', 'Corian'] },
      { label: 'Cabinet Color', key: 'cabinet_color', options: ['White', 'Wood finish', 'Dark Gray', 'Navy Blue'] },
      { label: 'Backsplash', key: 'backsplash', options: ['Subway tiles', 'Mosaic', 'Full slab', 'Patterned'] },
      { label: 'Layout', key: 'kitchen_layout', options: ['L-shape', 'U-shape', 'Parallel', 'Island'] },
      { label: 'Splash Height', key: 'splash_height', options: ['Standard (600mm)', 'Extended (900mm)', 'Full Wall'] },
      { label: 'Flooring', key: 'flooring', options: ['Vitrified Tiles', 'Ceramic', 'Marble', 'Anti-skid Tiles'] },
    );
  } else if (roomType === 'bedroom' || roomType === 'master_bedroom') {
    categories.push(
      { label: 'Bed Position', key: 'bed_position', options: ['Center wall', 'Left wall', 'Right wall'] },
      { label: 'Wardrobe', key: 'wardrobe_style', options: ['Sliding doors', 'Hinged doors', 'Walk-in closet'] },
      { label: 'Flooring', key: 'flooring', options: ['Wood Laminate', 'Vitrified Tiles', 'Marble', 'Carpet'] },
      { label: 'Headboard', key: 'headboard', options: ['Upholstered', 'Wood panel', 'Fabric panel', 'Wallpaper accent'] },
    );
  } else if (roomType === 'hall') {
    categories.push(
      { label: 'Sofa Type', key: 'sofa_type', options: ['L-shape', '3-seater', '2+1 set', 'Sectional'] },
      { label: 'TV Unit', key: 'tv_unit', options: ['Wall-mounted panel', 'Floor-standing', 'Built-in unit'] },
      { label: 'Flooring', key: 'flooring', options: ['Wood Laminate', 'Vitrified Tiles', 'Marble', 'Polished Concrete'] },
    );
  } else if (roomType === 'dining') {
    categories.push(
      { label: 'Dining Table', key: 'dining_table', options: ['4-seater', '6-seater', '8-seater', 'Round table'] },
      { label: 'Flooring', key: 'flooring', options: ['Wood Laminate', 'Vitrified Tiles', 'Marble', 'Polished Concrete'] },
      { label: 'Lighting', key: 'lighting', options: ['Chandelier', 'Pendant lights', 'Recessed', 'Track lights'] },
    );
  } else if (roomType === 'puja') {
    categories.push(
      { label: 'Material', key: 'puja_material', options: ['Teak Wood', 'Marble', 'Corian', 'MDF with Laminate'] },
      { label: 'Style', key: 'puja_style', options: ['Traditional', 'Contemporary', 'Minimalist', 'Ornate'] },
      { label: 'Backpanel', key: 'backpanel', options: ['CNC Jali', 'Bell Brass', 'Marble Panel', 'Backlit Panel'] },
    );
  } else if (roomType === 'study') {
    categories.push(
      { label: 'Desk Type', key: 'desk_type', options: ['L-shape desk', 'Straight desk', 'Built-in wall desk', 'Standing desk'] },
      { label: 'Storage', key: 'storage', options: ['Open shelves', 'Closed cabinets', 'Mix of both', 'Floor-to-ceiling bookshelf'] },
      { label: 'Flooring', key: 'flooring', options: ['Wood Laminate', 'Carpet', 'Vitrified Tiles'] },
    );
  } else if (roomType === 'balcony') {
    categories.push(
      { label: 'Style', key: 'balcony_style', options: ['Garden seating', 'Reading nook', 'Utility/drying', 'Open air dining'] },
      { label: 'Flooring', key: 'flooring', options: ['Deck Tiles', 'Artificial Grass', 'Ceramic Tiles', 'Natural Stone'] },
      { label: 'Railing', key: 'railing', options: ['Glass', 'MS Railing', 'SS Railing', 'Concrete with planter'] },
    );
  }

  // All rooms get color theme
  categories.push(COLOR_THEMES);
  return categories;
}

function buildModificationString(options: Record<string, string>, freeText: string): string {
  const parts: string[] = [];
  Object.entries(options).forEach(([key, value]) => {
    if (value) {
      const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      parts.push(`- ${label}: change to ${value}`);
    }
  });
  if (freeText.trim()) {
    parts.push(`- Additional changes: ${freeText.trim()}`);
  }
  return parts.join('\n');
}

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type RenderTypeKey = 'plan' | 'elevation' | 'render3d';

interface RenderEntry {
  roomId: string;
  type: RenderTypeKey;
  imageData: string;
  timestamp: number;
  isEdited?: boolean;
}

type RenderCache = Record<string, RenderEntry[]>;

interface Props {
  layout: Layout;
  interiorSelections: Record<string, RoomInterior>;
  moodBoard: InteriorMoodBoard;
  /** finished (clear) room sizes in metres, the same sizes the interior sheets and BOQ use */
  clearDims?: Record<string, { width: number; depth: number }>;
  /** saves a room's samples (photo item + quoted price) so the interior BOQ uses them */
  onRoomChange?: (next: RoomInterior) => void;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function cacheKey(roomId: string, type: RenderTypeKey): string {
  return `${roomId}_${type}`;
}

function roomLabel(room: Room): string {
  const base = ROOM_TYPE_LABELS[room.type] || room.type;
  return room.name || base;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

const InteriorAIDrawings: React.FC<Props> = ({ layout, interiorSelections, moodBoard, onRoomChange, clearDims }) => {
  /* ---------- derived data ---------- */
  const rooms = layout.floors.flatMap(f => f.rooms).filter(r => ALLOWED_TYPES.includes(r.type));

  /* ---------- state ---------- */
  const [selectedRoomId, setSelectedRoomId] = useState<string>(rooms[0]?.id ?? '');
  const [selectedType, setSelectedType] = useState<RenderTypeKey>('plan');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [renderCache, setRenderCache] = useState<RenderCache>({});
  /** renders are filed under the rooms and their selections (not prices), and come back after a reload */
  const design = useMemo(() => designId('interior', rooms.map(r => [r.id, r.name, r.type, r.width, r.depth]),
    Object.values(interiorSelections).map(({ samples: _samples, ...sel }) => sel)), [rooms, interiorSelections]);
  const projectId = useActiveProjectId();
  useEffect(() => {
    let cancelled = false;
    const restored: RenderCache = {};
    for (const r of rooms) for (const t of ['plan', 'elevation', 'render3d'] as RenderTypeKey[]) {
      const list = loadRenders(design, `${r.id}:${t}`);
      if (list.length) restored[cacheKey(r.id, t)] = list.map(x => ({ roomId: r.id, type: t, imageData: x.imageData, timestamp: x.timestamp, isEdited: !!x.isEdited }));
    }
    setRenderCache(restored);
    // renders filed under the saved project come back on any device
    if (projectId) fetchProjectAssets(projectId).then(assets => {
      if (cancelled) return;
      const add = assets.filter(a => a.kind === 'interior_render' && a.url && a.roomId && a.key.startsWith(`${design}:`))
        .sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''));
      if (!add.length) return;
      setRenderCache(prev => {
        const next = { ...prev };
        for (const a of add) {
          const t = (a.view ?? 'render3d') as RenderTypeKey, k = cacheKey(a.roomId!, t), list = next[k] ?? [];
          if (!list.some(x => x.imageData === a.url)) next[k] = [...list, { roomId: a.roomId!, type: t, imageData: a.url!, timestamp: a.updatedAt ? Date.parse(a.updatedAt) : 0, isEdited: !!a.edited }];
        }
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [design, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    for (const list of Object.values(renderCache)) if (list.length) saveRenders(design, `${list[0].roomId}:${list[0].type}`, list.map(x => ({ imageData: x.imageData, timestamp: x.timestamp, isEdited: x.isEdited })));
  }, [renderCache, design]);
  const abortRef = useRef(false);

  /* ---------- edit design state ---------- */
  const [editPanelOpen, setEditPanelOpen] = useState(false);
  const [editOptions, setEditOptions] = useState<Record<string, string>>({});
  const [editFreeText, setEditFreeText] = useState('');
  /* ---------- swap a material from the customer's sample photo ---------- */
  const [sampleTarget, setSampleTarget] = useState('floor');
  const [sampleImg, setSampleImg] = useState<string | null>(null);
  const [sampleNote, setSampleNote] = useState('');
  const [samplePrice, setSamplePrice] = useState('');
  const [tileSize, setTileSize] = useState('600x600');
  const [sampleQty, setSampleQty] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  /** Save the sample's price to the room so the interior BOQ uses it. */
  /** Saves the sample (price, and for floors the photo and tile size used as the 3D texture). */
  const saveSamplePrice = useCallback((photoUrl?: string | null): boolean => {
    const interior = interiorSelections[selectedRoomId], item = sampleItem(sampleTarget), typed = Number(samplePrice);
    if (!onRoomChange || !interior || !item) return false;
    const prev = interior.samples?.[item.key];
    const rate = typed > 0 ? typed : (prev?.rate ?? 0);
    if (!(rate > 0) && !photoUrl) return false;
    const qty = item.unit === 'nos' || item.unit === 'set' || item.unit === 'rft' ? Math.max(1, Number(sampleQty) || item.defaultQty || 1) : undefined;
    const label = sampleNote.trim() ? `${item.label} — ${sampleNote.trim().slice(0, 80)}` : item.label;
    const photo = photoUrl || (item.key === 'floor' ? prev?.photo : undefined);
    const tile = item.key === 'floor' && /^\d{2,4}x\d{2,4}$/.test(tileSize) ? tileSize : (item.key === 'floor' ? prev?.tileSize : undefined);
    const sample = { label, rate, ...(qty ? { qty } : {}), ...(photo ? { photo } : {}), ...(tile ? { tileSize: tile } : {}) };
    onRoomChange({ ...interior, samples: { ...(interior.samples ?? {}), [item.key]: sample } });
    setSavedMsg(rate > 0
      ? `Saved: ${item.label} at ₹${rate.toLocaleString('en-IN')} per ${UNIT_LABEL[item.unit].replace(/s$/, '')} — see the Cost tab.`
      : 'Photo saved: the 3D floor now shows your tile.');
    return true;
  }, [interiorSelections, selectedRoomId, sampleTarget, samplePrice, sampleQty, sampleNote, tileSize, onRoomChange]);
  const removeSample = useCallback((key: string) => {
    const interior = interiorSelections[selectedRoomId];
    if (!onRoomChange || !interior?.samples) return;
    const next = { ...interior.samples }; delete next[key];
    onRoomChange({ ...interior, samples: next });
  }, [interiorSelections, selectedRoomId, onRoomChange]);

  /* ---------- generate single image via API route ---------- */
  const generateImage = useCallback(
    async (roomId: string, type: RenderTypeKey, modificationPrompt?: string, fresh = false): Promise<RenderEntry | null> => {
      const room = rooms.find(r => r.id === roomId);
      if (!room) throw new Error('Room not found');
      const interior = interiorSelections[roomId];

      const renderType: InteriorRenderType = type === 'plan' ? 'plan' : type === 'elevation' ? 'elevation' : 'render3d';
      const roomMoodBoard = interior ? STYLE_TEMPLATES[interior.style] : moodBoard;
      // the render states the finished room size (inside the walls), as the sheets and the BOQ do
      const clear = clearDims?.[roomId];
      const sized = clear && clear.width > 0 && clear.depth > 0 ? { ...room, width: clear.width, depth: clear.depth } : room;
      let promptText = buildInteriorRoomPrompt(renderType, sized, interior, roomMoodBoard);

      // Append modifications if provided
      if (modificationPrompt) {
        promptText += `\n\n--- CUSTOMER MODIFICATIONS ---\nApply the following changes to the design above. Keep everything else exactly the same unless contradicted by these changes.\n${modificationPrompt}`;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), RENDER_TIMEOUT_MS);

      let response: Response;
      try {
        response = await authFetch('/api/generate-render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            projectId: projectId ?? 'interior-project',
            renderType: `interior_${type}`,
            fresh,
            asset: { kind: 'interior_render', key: `${design}:${roomId}:${type}`, roomId, roomName: room.name, view: type, edited: !!modificationPrompt },
          }),
          signal: controller.signal,
        });
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new Error('Render generation timed out after 45 seconds. Please try again.');
        }
        throw err;
      } finally {
        clearTimeout(timeoutId);
      }

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 429) {
          throw new Error('Rate limit reached. Please wait a few minutes and try again.');
        }
        throw new Error(data.error || `API Error (${response.status})`);
      }

      if (!data.success) {
        throw new Error(data.error || 'No image generated');
      }

      const imageUrl = data.imageUrl || data.imageDataUri;
      if (!imageUrl) {
        throw new Error('No image returned from API');
      }

      return {
        roomId,
        type,
        imageData: imageUrl,
        timestamp: Date.now(),
        isEdited: !!modificationPrompt,
      };
    },
    [rooms, interiorSelections, moodBoard, projectId, design, clearDims],
  );

  /* ---------- handle Generate click ---------- */
  const handleGenerate = useCallback(
    async (types?: RenderTypeKey[], modificationPrompt?: string, roomId = selectedRoomId) => {
      const typesToGen = types || [selectedType];
      setLoading(true);
      setError(null);
      abortRef.current = false;

      let updatedCache = { ...renderCache };

      for (const t of typesToGen) {
        if (abortRef.current) break;
        const typeLabel = RENDER_TYPES.find(rt => rt.key === t)?.label || t;
        const room = rooms.find(r => r.id === roomId);
        setProgress(`Generating ${typeLabel} for ${room ? roomLabel(room) : 'room'}…`);

        try {
          // asking again for a view this room already has means a new version; otherwise the saved one is reused
          const fresh = !modificationPrompt && (updatedCache[cacheKey(roomId, t)]?.length ?? 0) > 0;
          const entry = await generateImage(roomId, t, modificationPrompt, fresh);
          if (entry) {
            const key = cacheKey(roomId, t);
            updatedCache = {
              ...updatedCache,
              [key]: [...(updatedCache[key] || []), entry],
            };
            setRenderCache(updatedCache);
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Generation failed';
          setError(message);
          break;
        }
      }

      setLoading(false);
      setProgress('');
    },
    [selectedRoomId, selectedType, renderCache, rooms, generateImage],
  );

  /* ---------- handle Edit Re-render ---------- */
  const handleEditRerender = useCallback(() => {
    const modString = buildModificationString(editOptions, editFreeText);
    if (!modString) return;
    handleGenerate(undefined, modString);
  }, [editOptions, editFreeText, handleGenerate]);

  const pickSample = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please choose a photo (JPG or PNG).'); return; }
    try { setSampleImg(await fileToDataUri(await shrinkImage(file, 1280))); } catch { setError('Could not read that photo.'); }
  }, []);

  /** Re-render the current image with only the chosen element changed to the customer's sample. */
  const handleSampleRerender = useCallback(async (base: string) => {
    const t = sampleItem(sampleTarget);
    if (!t || !sampleImg) return;
    // a floor sample also keeps its photo, which becomes the texture of the 3D floor
    let photoUrl: string | null = null;
    if (sampleTarget === 'floor') {
      try {
        const up = await authFetch('/api/sample-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri: sampleImg }) });
        const d = await up.json();
        if (up.ok && d.url) photoUrl = d.url;
      } catch { /* the render still goes ahead without the 3D texture */ }
    }
    if (photoUrl || Number(samplePrice) > 0) saveSamplePrice(photoUrl);
    setLoading(true); setError(null); setProgress(`Re-rendering with your ${t.label.toLowerCase()}…`);
    const prompt = `You are editing an interior design render for a customer.
Image 1 is the current render of the room. Image 2 is a photo of the customer's chosen sample (${t.label}).
Edit image 1: replace ONLY ${t.change} with the product / material shown in image 2. Match its colour, pattern, veining, texture, sheen and finish as closely as possible${sampleNote.trim() ? `. Customer's note: ${sampleNote.trim().slice(0, 300)}` : ''}.
Keep everything else exactly as in image 1: the same camera angle and framing, room layout, walls, openings, furniture, other materials, and lighting mood. Keep realistic scale (e.g. tile size and grout lines in proportion to the room). Do not add text or watermarks. Output one photorealistic image.`;
    // keep the edited image the same shape as the render being edited
    const aspectRatio = await new Promise<string | undefined>((resolve) => {
      const im = new Image();
      im.onload = () => {
        const r = im.naturalWidth / Math.max(1, im.naturalHeight);
        const opts: [string, number][] = [['1:1', 1], ['4:3', 4 / 3], ['3:2', 1.5], ['16:9', 16 / 9], ['21:9', 21 / 9], ['3:4', 0.75], ['2:3', 2 / 3], ['9:16', 9 / 16]];
        resolve(opts.reduce((b, o) => (Math.abs(Math.log(o[1] / r)) < Math.abs(Math.log(b[1] / r)) ? o : b))[0]);
      };
      im.onerror = () => resolve(undefined);
      im.src = base;
    });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.max(RENDER_TIMEOUT_MS, 90000));
    try {
      const response = await authFetch('/api/generate-render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, images: [base, sampleImg], aspectRatio, projectId: projectId ?? 'interior-project', renderType: `interior_${selectedType}_sample`,
          asset: { kind: 'interior_render', key: `${design}:${selectedRoomId}:${selectedType}`, roomId: selectedRoomId, roomName: rooms.find(r => r.id === selectedRoomId)?.name, view: selectedType, edited: true } }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({ error: response.status === 504 ? 'This took too long. Please try again.' : `Server error (${response.status})` }));
      if (!response.ok || !data.success) throw new Error(response.status === 429 ? 'Render limit reached. Please wait and try again.' : data.error || 'No image generated');
      const imageUrl = data.imageUrl || data.imageDataUri;
      if (!imageUrl) throw new Error('No image returned');
      const key = cacheKey(selectedRoomId, selectedType);
      setRenderCache(prev => ({ ...prev, [key]: [...(prev[key] || []), { roomId: selectedRoomId, type: selectedType, imageData: imageUrl, timestamp: Date.now(), isEdited: true }] }));
    } catch (err: unknown) {
      setError(err instanceof Error && err.name === 'AbortError' ? 'This took too long. Please try again.' : err instanceof Error ? err.message : 'Re-render failed');
    } finally { clearTimeout(timeoutId); setLoading(false); setProgress(''); }
  }, [sampleTarget, sampleImg, sampleNote, selectedRoomId, selectedType, samplePrice, saveSamplePrice, projectId, design, rooms, tileSize]);

  const handleResetEdit = useCallback(() => {
    setEditOptions({});
    setEditFreeText('');
  }, []);

  const toggleEditOption = useCallback((key: string, value: string) => {
    setEditOptions(prev => {
      if (prev[key] === value) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: value };
    });
  }, []);

  /* ---------- download helper ---------- */
  const handleDownload = useCallback(async (imageData: string) => {
    const timestamp = Date.now();
    const a = document.createElement('a');
    a.href = imageData;
    a.download = `neevv-interior-render-${timestamp}.png`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  /* ---------- derived selections ---------- */
  const selectedRoom = rooms.find(r => r.id === selectedRoomId);
  const currentKey = cacheKey(selectedRoomId, selectedType);
  const currentRenders = renderCache[currentKey] || [];
  const latestRender = currentRenders[currentRenders.length - 1] ?? null;

  const roomRenderCount = (roomId: string) =>
    RENDER_TYPES.reduce((n, rt) => n + (renderCache[cacheKey(roomId, rt.key)]?.length || 0), 0);

  // Has any render been generated for this room (any type)?
  const hasAnyRender = roomRenderCount(selectedRoomId) > 0;

  // Edit categories for current room type
  const editCategories = getEditCategories(selectedRoom?.type || '');

  // Has any edit selections?
  const hasEditChanges = Object.keys(editOptions).length > 0 || editFreeText.trim().length > 0;

  /* ================================================================ */
  /*  RENDER                                                           */
  /* ================================================================ */

  if (rooms.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <p>No rooms available. Please define rooms in the layout first.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-auto md:h-[700px] border border-gray-200 rounded-xl overflow-hidden bg-white">
      {/* ==================== LEFT SIDEBAR ==================== */}
      <aside className="md:w-52 flex-shrink-0 border-b md:border-b-0 md:border-r border-gray-200 bg-gray-50 flex flex-col">
        <div className="px-3 py-2 border-b border-gray-200">
          <h3 className="font-semibold text-sm text-gray-900 flex items-center gap-1.5">
            <Eye size={14} className="text-gray-700" /> Rooms
          </h3>
        </div>
        <div className="flex-1 overflow-x-auto md:overflow-y-auto p-2 flex md:flex-col gap-1 md:space-y-0">
          {rooms.map(room => {
            const count = roomRenderCount(room.id);
            const active = room.id === selectedRoomId;
            return (
              <div key={room.id} className="flex-shrink-0 md:w-full rounded-lg border border-gray-200 bg-white p-1">
                <button
                  onClick={() => { setSelectedRoomId(room.id); setError(null); setEditPanelOpen(false); handleResetEdit(); }}
                  className={`text-sm px-2 py-1.5 rounded-lg w-full text-left flex items-center gap-2 transition-colors ${
                    active ? 'bg-blue-600 text-white font-medium' : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <span className="truncate flex-1">{roomLabel(room)}</span>
                  {count > 0 && (
                    <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                      active ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-600'
                    }`}>{count}</span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setSelectedRoomId(room.id);
                    setSelectedType('plan');
                    setError(null);
                    setEditPanelOpen(false);
                    handleResetEdit();
                    void handleGenerate(['plan', 'elevation', 'render3d'], undefined, room.id);
                  }}
                  className="mt-1 w-full rounded-md px-2 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                  aria-label={`Preview this room: ${roomLabel(room)}`}
                >
                  {loading && active ? 'Generating preview…' : 'Preview this room'}
                </button>
              </div>
            );
          })}
        </div>
        {/* render progress summary — hidden on mobile */}
        <div className="hidden md:block border-t border-gray-200 px-3 py-2">
          <p className="text-xs text-gray-500 mb-1">Render Coverage</p>
          {rooms.map(room => {
            const has = (t: RenderTypeKey) => (renderCache[cacheKey(room.id, t)]?.length || 0) > 0;
            return (
              <div key={room.id} className="flex items-center gap-1 text-xs mb-0.5">
                <span className="truncate flex-1 text-gray-600">{roomLabel(room).slice(0, 12)}</span>
                <span className={`w-2 h-2 rounded-full ${has('plan') ? 'bg-green-500' : 'bg-gray-200'}`} title="Plan" />
                <span className={`w-2 h-2 rounded-full ${has('elevation') ? 'bg-blue-500' : 'bg-gray-200'}`} title="Elevation" />
                <span className={`w-2 h-2 rounded-full ${has('render3d') ? 'bg-amber-500' : 'bg-gray-200'}`} title="3D" />
              </div>
            );
          })}
          <div className="flex gap-2 mt-1 text-[10px] text-gray-400">
            <span className="flex items-center gap-0.5"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Plan</span>
            <span className="flex items-center gap-0.5"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Elev</span>
            <span className="flex items-center gap-0.5"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> 3D</span>
          </div>
        </div>
      </aside>

      {/* ==================== MAIN PANEL ==================== */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* ---------- TOP BAR ---------- */}
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-gray-200 bg-gray-50 flex-wrap">
          {/* Render type dropdown */}
          <select
            className="text-sm border border-gray-300 rounded-lg px-2 py-1 bg-white text-gray-800"
            value={selectedType}
            onChange={e => { setSelectedType(e.target.value as RenderTypeKey); setError(null); }}
          >
            {RENDER_TYPES.map(rt => (
              <option key={rt.key} value={rt.key}>{rt.label}</option>
            ))}
          </select>

          <span className="text-xs text-gray-500">Preview any room without configuring the whole home.</span>
          {/* generate button */}
          <button
            className="text-sm bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700 disabled:opacity-80 flex items-center gap-1"
            disabled={loading}
            onClick={() => handleGenerate()}
          >
            {loading ? <span className="animate-spin">⏳</span> : <Sparkles size={13} />}
            Generate
          </button>

          {/* generate all 3 for this room */}
          <button
            className="text-sm border border-gray-300 text-gray-700 px-3 py-1 rounded-lg hover:bg-gray-100 disabled:opacity-80 flex items-center gap-1"
            disabled={loading}
            onClick={() => handleGenerate(['plan', 'elevation', 'render3d'])}
            title="Generate Plan + Elevation + 3D for this room"
          >
            <Camera size={13} />
            All 3
          </button>

          {/* Edit Design button — only shows after renders exist */}
          {hasAnyRender && (
            <button
              className={`text-sm px-3 py-1 rounded-lg flex items-center gap-1 transition-colors ${
                editPanelOpen
                  ? 'text-white'
                  : 'border border-amber-400 text-amber-700 hover:bg-amber-50'
              }`}
              style={editPanelOpen ? { backgroundColor: BRAND_GREEN } : undefined}
              onClick={() => setEditPanelOpen(!editPanelOpen)}
              disabled={loading}
            >
              {editPanelOpen ? <X size={13} /> : <Pencil size={13} />}
              {editPanelOpen ? 'Close' : 'Edit Design'}
            </button>
          )}

          {/* stop button */}
          {loading && (
            <button
              className="text-sm bg-red-600 text-white px-3 py-1 rounded-lg hover:bg-red-700 flex items-center gap-1"
              onClick={() => { abortRef.current = true; }}
              title="Stop generation"
            >
              ✕ Stop
            </button>
          )}
        </div>

        {/* ---------- render type description ---------- */}
        <div className="px-4 py-1.5 text-xs text-gray-500 border-b border-gray-100">
          {RENDER_TYPES.find(rt => rt.key === selectedType)?.description}
          {selectedRoom && (
            <span className="ml-2 text-gray-700 font-medium">
              — {roomLabel(selectedRoom)}
              {selectedRoom.width && selectedRoom.depth
                ? ` (${Math.round(selectedRoom.width * 3.281)}′ × ${Math.round(selectedRoom.depth * 3.281)}′)`
                : ''}
            </span>
          )}
        </div>

        {/* ========== EDIT DESIGN PANEL ========== */}
        {editPanelOpen && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 space-y-3 overflow-y-auto max-h-[70vh]">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                <Pencil size={14} className="text-amber-600" />
                Edit Design — {selectedRoom ? roomLabel(selectedRoom) : 'Room'}
              </h4>
              {hasEditChanges && (
                <button
                  className="text-xs text-gray-500 hover:text-red-500 underline"
                  onClick={handleResetEdit}
                >
                  Reset all
                </button>
              )}
            </div>

            {/* Quick option categories */}
            {editCategories.map(cat => (
              <div key={cat.key}>
                <label className="text-xs font-semibold text-gray-700 mb-1 block">{cat.label}</label>
                <div className="flex flex-wrap gap-1.5">
                  {cat.options.map(opt => {
                    const isActive = editOptions[cat.key] === opt;
                    return (
                      <button
                        key={opt}
                        onClick={() => toggleEditOption(cat.key, opt)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-all ${
                          isActive
                            ? 'text-white border-transparent'
                            : 'bg-white text-gray-600 border-gray-300 hover:border-gray-500'
                        }`}
                        style={isActive ? { backgroundColor: BRAND_GREEN, borderColor: BRAND_GREEN } : undefined}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Customer's own sample photo */}
            <div className="bg-white border border-amber-200 rounded-lg p-3 space-y-2">
              <label className="text-xs font-semibold text-gray-700 flex items-center gap-1"><ImagePlus size={13} className="text-amber-600" /> Use my own sample — photo of a tile, light, tap, laminate…</label>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_ITEMS.map(t => (
                  <button key={t.key} onClick={() => { setSampleTarget(t.key); setSamplePrice(''); setSampleQty(''); setSavedMsg(null); }}
                    className={`px-2.5 py-1 rounded-full text-xs border ${sampleTarget === t.key ? 'text-white border-transparent' : 'bg-white text-gray-600 border-gray-300 hover:border-gray-500'}`}
                    style={sampleTarget === t.key ? { backgroundColor: BRAND_GREEN } : undefined}>{t.label}</button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <label className="cursor-pointer text-xs border border-dashed border-gray-400 rounded-lg px-3 py-2 bg-gray-50 hover:bg-gray-100 flex items-center gap-1.5">
                  <Camera size={13} /> {sampleImg ? 'Change photo' : 'Take / choose photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={e => { pickSample(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {sampleImg && <img src={sampleImg} alt="Your sample" className="w-14 h-14 object-cover rounded border border-gray-300" />}
                {sampleImg && <button className="text-xs text-gray-500 underline" onClick={() => setSampleImg(null)}>Remove</button>}
              </div>
              <input className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5" placeholder="Optional: size / finish, e.g. 600×1200 matte, brand & code"
                value={sampleNote} onChange={e => setSampleNote(e.target.value)} maxLength={300} />
              {(() => {
                const it = sampleItem(sampleTarget);
                if (!it || !onRoomChange) return null;
                const perPiece = it.unit !== 'sqft';
                return (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-[11px] text-gray-600">{it.priceLabel}
                      <input type="number" min={0} inputMode="decimal" className="block w-32 text-sm border border-gray-300 rounded-lg px-2 py-1 mt-0.5" placeholder="e.g. 120"
                        value={samplePrice} onChange={e => { setSamplePrice(e.target.value); setSavedMsg(null); }} />
                    </label>
                    {sampleTarget === 'floor' && <label className="text-[11px] text-gray-600">Tile size (mm)
                      <input type="text" className="block w-28 text-sm border border-gray-300 rounded-lg px-2 py-1 mt-0.5" placeholder="600x600"
                        value={tileSize} onChange={e => setTileSize(e.target.value.trim())} />
                    </label>}
                    {perPiece && <label className="text-[11px] text-gray-600">Quantity ({UNIT_LABEL[it.unit]})
                      <input type="number" min={1} className="block w-20 text-sm border border-gray-300 rounded-lg px-2 py-1 mt-0.5" placeholder={String(it.defaultQty ?? 1)}
                        value={sampleQty} onChange={e => { setSampleQty(e.target.value); setSavedMsg(null); }} />
                    </label>}
                    <button className="text-xs border border-gray-400 rounded-lg px-3 py-1.5 bg-white hover:bg-gray-50 disabled:opacity-50"
                      disabled={!(Number(samplePrice) > 0)} onClick={() => saveSamplePrice()}>Update BOQ with this price</button>
                    <p className="w-full text-[11px] text-gray-500">{it.boqNote} Price is saved for this room even without a photo.{sampleTarget !== 'floor' && ' The 3D room view shows only floor samples for now; this one appears in the render and the cost.'}</p>
                  </div>
                );
              })()}
              {savedMsg && <p className="text-[11px] text-emerald-700">{savedMsg}</p>}
              <button
                className="text-sm text-white px-4 py-1.5 rounded-lg hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 font-medium"
                style={{ backgroundColor: BRAND_GREEN }}
                disabled={loading || !sampleImg || !latestRender}
                onClick={() => latestRender && handleSampleRerender(latestRender.imageData)}
              >
                <Sparkles size={13} /> Re-render with my sample{Number(samplePrice) > 0 ? ' & update BOQ' : ''}
              </button>
              {(() => {
                const saved = Object.entries(interiorSelections[selectedRoomId]?.samples ?? {});
                if (!saved.length) return null;
                return (
                  <div className="text-[11px] text-gray-700 border-t border-amber-100 pt-2 space-y-1">
                    <div className="font-semibold">Your samples in the BOQ for this room</div>
                    {saved.map(([k, v]) => { const it = sampleItem(k); return (
                      <div key={k} className="flex items-center gap-2">
                        <span className="flex-1">{v.label}: ₹{v.rate.toLocaleString('en-IN')} / {it ? UNIT_LABEL[it.unit].replace(/s$/, '') : 'unit'}{v.qty ? ` × ${v.qty}` : ''}</span>
                        <button className="text-red-500 underline" onClick={() => removeSample(k)}>Remove</button>
                      </div>
                    ); })}
                  </div>
                );
              })()}
              {!latestRender && <p className="text-[11px] text-gray-500">Generate a render of this view first; your sample is applied to it.</p>}
              <p className="text-[11px] text-gray-400">Only the chosen item changes in the picture; layout, furniture and camera stay the same. The look is AI-generated — confirm the actual product, size and price with your supplier.</p>
            </div>

            {/* Free text */}
            <div>
              <label className="text-xs font-semibold text-gray-700 mb-1 block">Additional Changes</label>
              <textarea
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
                rows={2}
                placeholder="e.g., Add a niche shelf in shower area, use Italian marble look, change door to sliding..."
                value={editFreeText}
                onChange={e => setEditFreeText(e.target.value)}
              />
            </div>

            {/* Re-render button */}
            <div className="flex items-center gap-3">
              <button
                className="text-sm text-white px-4 py-1.5 rounded-lg hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 font-medium"
                style={{ backgroundColor: BRAND_GREEN }}
                disabled={loading || !hasEditChanges}
                onClick={handleEditRerender}
              >
                <RefreshCw size={13} />
                Re-render with changes
              </button>
              <span className="text-xs text-gray-500">
                {Object.keys(editOptions).length} option{Object.keys(editOptions).length !== 1 ? 's' : ''} selected
                {editFreeText.trim() ? ' + custom text' : ''}
              </span>
            </div>
          </div>
        )}

        {/* ---------- ERROR ---------- */}
        {error && (
          <div className="mx-4 mt-2">
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2 flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-600 flex-shrink-0" />
              <span className="text-sm text-red-800 flex-1">{error}</span>
              <button className="text-red-400 hover:text-red-600 text-sm" onClick={() => setError(null)}>✕</button>
            </div>
          </div>
        )}

        {/* ---------- MAIN IMAGE AREA ---------- */}
        <div className="flex-1 relative flex items-center justify-center overflow-hidden p-4">
          {loading && (
            <div className="absolute inset-0 z-20 bg-white/80 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-medium text-blue-600 animate-pulse">{progress}</p>
            </div>
          )}

          {latestRender ? (
            <div className="relative max-h-full max-w-full">
              <img
                src={latestRender.imageData}
                alt={`${selectedType} render`}
                className="max-h-[480px] w-auto rounded-lg shadow-lg border border-gray-200 object-contain"
              />
              {/* Badges */}
              <div className="absolute top-2 left-2 flex gap-1">
                {latestRender.isEdited && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-700 border border-amber-300 flex items-center gap-1">
                    <Pencil size={10} /> Edited
                  </span>
                )}
              </div>
              <div className="absolute top-2 right-2 flex gap-1">
                <button
                  className="w-7 h-7 rounded-full bg-white/80 backdrop-blur flex items-center justify-center hover:bg-white shadow"
                  onClick={() => handleDownload(latestRender.imageData)}
                  title="Download"
                >
                  <Download size={13} className="text-gray-700" />
                </button>
                <button
                  className="w-7 h-7 rounded-full bg-white/80 backdrop-blur flex items-center justify-center hover:bg-white shadow"
                  onClick={() => handleGenerate()}
                  title="Regenerate"
                  disabled={loading}
                >
                  <RefreshCw size={13} className="text-gray-700" />
                </button>
              </div>
              <p className="mt-2 text-center text-[10px] text-gray-500">
                PRELIMINARY DESIGN — VERIFY WITH LICENSED PROFESSIONAL BEFORE EXECUTION
              </p>
            </div>
          ) : !loading ? (
            <div className="flex flex-col items-center gap-4 text-gray-400">
              <Camera size={56} strokeWidth={1} />
              <p className="text-sm text-gray-500">No {RENDER_TYPES.find(rt => rt.key === selectedType)?.label} yet</p>
              <button
                className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2 text-sm"
                onClick={() => handleGenerate()}
              >
                <Sparkles size={15} />
                Generate {RENDER_TYPES.find(rt => rt.key === selectedType)?.label}
              </button>
            </div>
          ) : null}
        </div>

        {/* ---------- THUMBNAIL HISTORY STRIP ---------- */}
        {currentRenders.length > 1 && (
          <div className="border-t border-gray-200 bg-gray-50 px-4 py-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-xs text-gray-500 flex-shrink-0">History</span>
              <ChevronRight size={12} className="text-gray-300 flex-shrink-0" />
              {currentRenders.map((entry, idx) => (
                <button
                  key={entry.timestamp}
                  onClick={() => {
                    const updated = { ...renderCache };
                    const arr = [...(updated[currentKey] || [])];
                    const [item] = arr.splice(idx, 1);
                    arr.push(item);
                    updated[currentKey] = arr;
                    setRenderCache(updated);
                  }}
                  className={`flex-shrink-0 rounded-md border-2 overflow-hidden transition-all hover:scale-105 relative ${
                    idx === currentRenders.length - 1 ? 'border-blue-600' : 'border-gray-200'
                  }`}
                >
                  <img
                    src={entry.imageData}
                    alt={`v${idx + 1}`}
                    className="w-16 h-12 object-cover"
                  />
                  {entry.isEdited && (
                    <span className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-amber-400 flex items-center justify-center">
                      <Pencil size={7} className="text-white" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default InteriorAIDrawings;
