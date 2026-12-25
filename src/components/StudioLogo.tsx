import React from 'react';

/** The professional site's name. Text, not an image, so it stays sharp and is read out as "neevv studio". */
export const StudioLogo: React.FC = () => (
  <span className="inline-flex items-center gap-3 whitespace-nowrap leading-none">
    <span className="text-[25px] font-extrabold tracking-tight text-studio-ink">neevv</span>
    <span className="border-l border-gray-300 py-0.5 pl-3 text-[15px] font-medium uppercase tracking-[0.12em] text-studio-brass">Studio</span>
  </span>
);
