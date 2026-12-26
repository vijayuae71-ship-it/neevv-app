/** neevv studio: the one name a project goes by, on every screen, sheet and file. */
export function studioProjectName(r?: { projectName?: string; companyName?: string; plotWidthFt?: number; plotDepthFt?: number } | null, mode = 'new_build'): string {
  const own = (r?.projectName || (mode === 'office_design' ? r?.companyName : '') || '').trim();
  if (own) return own;
  const size = r?.plotWidthFt && r?.plotDepthFt ? `${r.plotWidthFt} × ${r.plotDepthFt} ft ` : '';
  const kind = ({ interior_only: 'flat', office_design: 'office', room_design: 'room' } as Record<string, string>)[mode] ?? 'home';
  return size ? `${size}${kind}` : 'New project';
}

const NOW: Record<string, string> = { bangalore: 'Bengaluru', bangaluru: 'Bengaluru' };
/** The city as it is spelt today. The engines already treat both spellings as the same place. */
export const cityToday = (city?: string): string => { const c = (city ?? '').trim(); return NOW[c.toLowerCase()] ?? c; };
