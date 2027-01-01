import type { Layout } from '@/types';
import { generateDesignSeed } from './drawingPrompts';
import { extractOpeningsSchedule } from './openingsExtractor';

/** The plan as it is locked: with its design seed and its schedule of openings. */
export const prepareLayout = (layout: Layout): Layout => ({ ...layout, designSeed: generateDesignSeed(), openingsSchedule: layout.openingsSchedule ?? extractOpeningsSchedule(layout) });
