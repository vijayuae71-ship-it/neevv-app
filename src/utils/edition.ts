/**
 * Which site the person is on. architects.neevv.in is the architect (professional) edition;
 * neevv.in is the homeowner (personal) edition. ?edition=architect|personal overrides it for testing.
 */
export type Edition = 'personal' | 'architect';

export const SITES: Record<Edition, string> = {
  personal: 'https://neevv.in',
  architect: 'https://architects.neevv.in',
};

export function editionForHost(host: string, search = ''): Edition {
  const override = new URLSearchParams(search).get('edition');
  if (override === 'architect' || override === 'personal') return override;
  return host.toLowerCase().startsWith('architects.') ? 'architect' : 'personal';
}

/** Chooser positions (0 home, 1 interiors, 2 office, 3 room, 4 upload). Architects see upload, office, interiors, room, home. */
export const ARCHITECT_CHOOSER_ORDER = [4, 2, 1, 3, 0];

export const ARCHITECT_COPY = {
  headline: 'From plot to drawing set, ready for your review',
  sub: "Layouts, structure, BBS and BOQ generated from your brief and the plot. Your firm's title block, your rates, your clients.",
  cta: 'Start a project',
};

/** Professional section is the architect edition; personal is the homeowner edition. */
export function editionForSection(section: 'professional' | 'personal'): Edition {
  return section === 'professional' ? 'architect' : 'personal';
}
