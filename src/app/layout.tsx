import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/inter";
import "../styles/tailwind.css";
import "../styles/globals.css";
import ClientProviders from '../components/ClientProviders';
import FeedbackButton from '../components/FeedbackButton';

export const metadata: Metadata = {
  metadataBase: new URL('https://neevv.in'),
  title: "neevv — Architecture • Structure • MEP • Interiors",
  description: "AI home design for Indian builders: floor plans, 3D renders, working drawings and BOQ, with Vastu-aware layouts for professional review.",
  icons: { icon: "/logo.png" },
  alternates: { canonical: 'https://neevv.in' },
  openGraph: {
    title: "neevv — AI-Powered Home Design Studio",
    description: "Design your dream home in minutes. Free floor plans, 3D renders, 21+ preliminary working drawings, BOQ & cost estimation for professional review.",
    siteName: "neevv",
    type: "website",
    locale: "en_IN",
    url: 'https://neevv.in',
    images: [{ url: 'https://neevv.in/og-image.png', width: 1200, height: 630, alt: "neevv — AI-Powered Home Design Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "neevv — AI-Powered Home Design Studio",
    description: "Design your dream home in minutes. Free floor plans, 3D renders, working drawings & BOQ.",
    images: ['https://neevv.in/og-image.png'],
  },
  keywords: [
    "architecture", "home design", "floor plan", "3D render", "BOQ", "vastu", "NBC 2016", "Indian home", "AI architecture", "neevv",
    "30x40 house plan", "house plan India", "2BHK floor plan", "3BHK house plan", "vastu house plan", "house construction cost India",
    "working drawings", "building plan approval", "residential architect India", "house elevation design",
  ],
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "ProfessionalService",
  "name": "neevv",
  "description": "AI-powered architecture studio for Indian homeowners. Professional floor plans, 3D renders, 21+ working drawings, BOQ & interior design.",
  "url": "https://neevv.in",
  "logo": "https://neevv.in/logo.png",
  "image": "https://neevv.in/og-image.png",
  "priceRange": "\u20b90 - \u20b95000",
  "address": { "@type": "PostalAddress", "addressCountry": "IN" },
  "areaServed": { "@type": "Country", "name": "India" },
  "serviceType": ["Architecture", "Interior Design", "Structural Engineering", "MEP Engineering"],
  "knowsAbout": ["NBC 2016", "Vastu Shastra", "Indian Standard Codes", "Residential Architecture"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html data-theme="alfred-light">
      <body className="bg-white text-gray-900">
        {/* Google model-viewer for AR/3D */}
        <Script
          id="model-viewer"
          type="module"
          src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"
          strategy="afterInteractive"
        />
        {/* Three.js - loaded after page interactive, OrbitControls depends on THREE */}
        <Script
          id="three-core"
          src="/vendor/three-0.128.0/three.min.js"
          strategy="afterInteractive"
        />
        <Script
          id="three-orbit"
          src="/vendor/three-0.128.0/OrbitControls.js"
          strategy="afterInteractive"
        />
        {/* Google Analytics */}
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-E8FLZYV3NF"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-E8FLZYV3NF');
          `}
        </Script>
        {/* SEO structured data */}
        <Script
          id="structured-data"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <Script
          id="software-application-data"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            name: "neevv",
            applicationCategory: "DesignApplication",
            operatingSystem: "Web",
            url: "https://neevv.in",
            offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
          }) }}
        />
        {/* Light mode only */}
        <Script id="theme-init" strategy="beforeInteractive">
          {`document.documentElement.setAttribute('data-theme', 'alfred-light');`}
        </Script>
        <ClientProviders>{children}</ClientProviders>
        <FeedbackButton />
      </body>
    </html>
  );
}
