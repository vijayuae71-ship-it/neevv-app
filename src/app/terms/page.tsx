import type { Metadata } from 'next';
import LegalPage from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Terms — neevv' };

// Plain-language terms matching how the app works today. Have them reviewed by a lawyer before launch.
export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="6 December 2026">
      <p>By using neevv you agree to these terms.</p>
      <h2>What neevv gives you</h2>
      <p>neevv helps you plan a home or room: floor plans, 3D views, preliminary drawings, a material list and AI pictures of redesigned rooms. These are <b>preliminary and for discussion</b>. They are not a substitute for a licensed architect, structural engineer or your local authority&rsquo;s approval. Check all sizes, structure and prices with a qualified professional and your builder before you build.</p>
      <h2>AI pictures</h2>
      <p>Pictures are made by AI to show a look. Real materials, colours and sizes will differ.</p>
      <h2>Credits</h2>
      <p>Some features use credits. A picture is charged only when you keep it, and credits are returned when a clip or picture fails. Free beta credits can change or end. Prices for credit packs will be shown before you pay, and once bought, credits are used for the features shown.</p>
      <h2>Your content</h2>
      <p>You own your photos and designs. You allow us to process them to give you the service. Only upload photos you have the right to use.</p>
      <h2>Fair use</h2>
      <p>Do not misuse the service, try to break it, or use it to make unlawful content. We may limit or stop access if it is abused.</p>
      <h2>Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at Mumbai have jurisdiction over any dispute.</p>
      <h2>Changes</h2>
      <p>The service is in beta and features may change. We may update these terms and will show the date above.</p>
    </LegalPage>
  );
}
