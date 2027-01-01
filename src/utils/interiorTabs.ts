export type InteriorTab = 'moodboard' | 'drawings' | 'ai_renders' | 'restyle' | 'timeline' | 'cost';

/** the tabs, in order (the page's left menu lists the same ones) */
export const INTERIOR_TABS: { id: InteriorTab; label: string }[] = [
  { id: 'moodboard', label: 'Mood Board' },
  { id: 'drawings', label: 'Interior Drawings' },
  { id: 'ai_renders', label: 'Renders' },
  { id: 'restyle', label: 'Restyle My Rooms' },
  { id: 'timeline', label: 'Execution Plan' },
  { id: 'cost', label: 'Cost Estimation' },
];

/** the same tabs as neevv studio names them */
export const STUDIO_INTERIOR_TABS: { id: InteriorTab; label: string }[] = [
  { id: 'moodboard', label: 'Styles and rooms' }, { id: 'drawings', label: 'Room drawings' }, { id: 'ai_renders', label: 'AI pictures' },
  { id: 'restyle', label: 'Restyle a photo' }, { id: 'timeline', label: 'Work plan' }, { id: 'cost', label: 'Interior cost' },
];
