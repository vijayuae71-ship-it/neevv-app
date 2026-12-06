import React from 'react';
import SiteFooter from './SiteFooter';
import { BRAND_LOGO_URL, CONTACT } from '@/utils/brand';

export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-white">
      <header className="h-14 border-b border-gray-100 flex items-center px-5 md:px-10"><a href="/"><img src={BRAND_LOGO_URL} alt="neevv" className="h-8" /></a></header>
      <main className="flex-1 max-w-2xl w-full mx-auto px-5 py-10 text-gray-700 leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-gray-900 [&_h2]:mt-8 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
        <h1 className="text-3xl md:text-4xl font-extrabold text-gray-950">{title}</h1>
        <p className="text-sm text-gray-400 mt-1">Last updated {updated}</p>
        <div className="mt-6 space-y-3">{children}</div>
        <h2>Contact</h2>
        <p>{CONTACT.email ? <>Write to us at <a className="underline" href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.</> : 'Use the Feedback button on the site to reach us.'}</p>
      </main>
      <SiteFooter />
    </div>
  );
}
