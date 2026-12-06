import type { Metadata } from 'next';
import LegalPage from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Privacy — neevv' };

// Plain-language description of how the app really handles data. Have it reviewed by a lawyer before launch.
export default function Privacy() {
  return (
    <LegalPage title="Privacy" updated="6 December 2026">
      <p>We keep this short and plain. This page says what neevv collects, why, and who else sees it.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Your sign-in details (name, email) when you sign in with Google or email.</li>
        <li>What you enter to design a home or room: plot size, rooms, style choices.</li>
        <li>Photos you upload of your rooms, and the pictures made from them. They are kept privately in your account.</li>
        <li>Your details form (name, phone, city) if you choose to fill it in to get beta credits.</li>
        <li>Your credit balance and history, and payment references once payments are switched on.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To make your plans, drawings, material lists and room pictures, and to save them to your account.</li>
        <li>To keep your credit balance correct and prevent misuse.</li>
        <li>To improve the product. We look at usage and costs, not at your private photos.</li>
      </ul>
      <h2>Who else sees it</h2>
      <p>To make pictures and read plans, your photo or drawing and your choices are sent to AI services we use (such as OpenAI, Google and Anthropic) and come back as the result. Payments, when on, are handled by Razorpay; we never see your card details. Your data is stored with Google Firebase and Google Cloud in India. We do not sell your data.</p>
      <h2>Your choices</h2>
      <p>You can ask us to delete your account, photos and pictures at any time. Anonymous visitors can use parts of the site without signing in; their work may not be saved.</p>
    </LegalPage>
  );
}
