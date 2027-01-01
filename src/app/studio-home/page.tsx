import type { Metadata } from 'next';
import { FrontPage } from '@/components/FrontPage';
import { SITES } from '@/utils/edition';

// The address stays "/": src/middleware.ts shows this page for architects.neevv.in.
const title = 'neevv studio: plans, 3D and BOQ for architects and designers';
export const metadata: Metadata = { title, alternates: { canonical: SITES.architect } };

export default function Page() {
  return <FrontPage edition="architect" />;
}
