import React from 'react';
import { BRAND_LOGO_URL } from '@/utils/brand';

/** The professional site's name: the neevv logo with "studio" beside it, the same on every screen. */
export const StudioLogo: React.FC = () => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap text-xl font-medium leading-none text-studio-ink">
    <img src={BRAND_LOGO_URL} alt="neevv" className="h-7 w-auto sm:h-8" />studio
  </span>
);
