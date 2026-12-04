/**
 * The parts of a room the customer can change in the restyle. Shared by the screen and the server.
 * Each choice is a plain material or type name; the server only accepts names from this list.
 */
export const RESTYLE_PARTS = {
  countertop: { label: 'Countertop', options: ['quartz', 'granite', 'marble', 'Kota stone'] },
  cabinet: { label: 'Cabinet finish', options: ['laminate', 'PU gloss', 'veneer', 'acrylic'] },
  drawers: { label: 'Drawers and hardware', options: ['tandem box drawers', 'soft-close hinges', 'plain drawers'] },
  backsplash: { label: 'Backsplash', options: ['ceramic tile', 'glass', 'stone'] },
  floor: { label: 'Floor', options: ['vitrified tile', 'marble', 'wood-look laminate'] },
} as const;

export type RestylePartKey = keyof typeof RESTYLE_PARTS;
export type RestyleParts = Partial<Record<RestylePartKey, string>>;

/** Keeps only known parts with an allowed option. Anything else is dropped. */
export function cleanParts(input: unknown): RestyleParts {
  const out: RestyleParts = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of Object.keys(RESTYLE_PARTS) as RestylePartKey[]) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'string' && (RESTYLE_PARTS[key].options as readonly string[]).includes(v)) out[key] = v;
  }
  return out;
}

/** The change lines for the picture prompt, e.g. "countertop: quartz". */
export function partLines(parts: RestyleParts): string[] {
  return (Object.keys(RESTYLE_PARTS) as RestylePartKey[])
    .filter(k => parts[k])
    .map(k => `${RESTYLE_PARTS[k].label.toLowerCase()}: ${parts[k]}`);
}
