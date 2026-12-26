'use client';
import React from 'react';
import { BRAND_LOGO_URL, CONTACT } from '@/utils/brand';
import { useEdition } from '@/hooks/useEdition';
import { wordingFor } from '@/utils/wording';
import { StudioLogo } from './StudioLogo';

/** Footer for public pages. Contact lines appear only once the details are filled in (src/utils/brand.ts). */
export default function SiteFooter() {
  const edition = useEdition();
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-gray-200 bg-sand">
      <div className="max-w-6xl mx-auto px-5 md:px-10 py-10 grid gap-8 md:grid-cols-3 text-sm text-gray-600">
        <div className="space-y-3">
          <a href="/" aria-label={`${edition === 'architect' ? 'neevv studio' : 'neevv'} home`} className="inline-flex min-h-11 items-center transition-opacity hover:opacity-80">
            {edition === 'architect' ? <StudioLogo /> : <img src={BRAND_LOGO_URL} alt="neevv" className="h-8" />}
          </a>
          <p className="text-gray-500">{wordingFor(edition).footerTagline}</p>
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-gray-900">Explore</p>
          <ul>
            <li><a href={edition === 'architect' ? '/#notes' : '/#showcase'} className="hover:text-gray-900 inline-block py-1.5">{edition === 'architect' ? 'What you control' : 'Showcase'}</a></li>
            <li><a href={edition === 'architect' ? '/#house' : '/#how-it-works'} className="hover:text-gray-900 inline-block py-1.5">{edition === 'architect' ? 'One house' : 'How it works'}</a></li>
            <li><a href="/blog" className="hover:text-gray-900 inline-block py-1.5">Blog</a></li>
            <li><a href="/privacy" className="hover:text-gray-900 inline-block py-1.5">Privacy</a></li>
            <li><a href="/terms" className="hover:text-gray-900 inline-block py-1.5">Terms</a></li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-gray-900">Contact</p>
          {CONTACT.email || CONTACT.phone || CONTACT.address ? (
            <ul>
              {CONTACT.email && <li><a href={`mailto:${CONTACT.email}`} className="hover:text-gray-900 inline-block py-1.5">{CONTACT.email}</a></li>}
              {CONTACT.phone && <li><a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`} className="hover:text-gray-900 inline-block py-1.5">{CONTACT.phone}</a></li>}
              {CONTACT.address && <li className="whitespace-pre-line">{CONTACT.address}</li>}
            </ul>
          ) : (
            <p className="text-gray-500">Use the Feedback button to reach us.</p>
          )}
        </div>
      </div>
      <div className="border-t border-gray-100 py-4 pb-24 md:pb-4 text-center text-xs text-gray-400">© {year} {CONTACT.legalName || 'neevv'}. All rights reserved.</div>
    </footer>
  );
}
