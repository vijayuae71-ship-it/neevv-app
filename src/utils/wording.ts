import type { Edition } from '@/utils/edition';

/**
 * Wording that differs between the homeowner (neevv.in) and architect (neevv.in/architects) editions.
 * Change the architect text here; homeowner text stays as it was.
 */
export const WORDING: Record<Edition, {
  sectionTitle: string;
  sectionCta: string;
  intakeHomeStep: string;
  intakeHomeCard: string;
  shareMessage: string;
  footerTagline: string;
}> = {
  personal: {
    sectionTitle: 'Design your space',
    sectionCta: 'Design my space',
    intakeHomeStep: 'Your home',
    intakeHomeCard: 'Your Home',
    shareMessage: 'Here is your home design',
    footerTagline: 'Plan, see and design your home in 3D. Free while we are in beta.',
  },
  architect: {
    sectionTitle: 'Your projects',
    sectionCta: 'Start a project',
    intakeHomeStep: 'The project',
    intakeHomeCard: 'The project',
    shareMessage: 'Project drawings for review',
    footerTagline: 'Plots to drawing sets for architects and designers. Free while we are in beta.',
  },
};

export function wordingFor(edition: Edition) {
  return WORDING[edition];
}
