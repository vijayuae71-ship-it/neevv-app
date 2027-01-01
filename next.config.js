/**
 * Sent with every page. The frame rule stops other sites from showing neevv inside their own page.
 * Pop-ups stay allowed, because Google sign-in opens in one.
 */
const SELF_ONLY = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
/** The fuller rule is only watched for now: the browser writes what it would block to its console, and blocks nothing. */
const WATCHED = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://www.googletagmanager.com https://apis.google.com https://ajax.googleapis.com https://www.gstatic.com https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https://storage.googleapis.com",
  "connect-src 'self' data: blob: https://*.googleapis.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.gstatic.com https://*.razorpay.com https://neevv-app-196024286149.asia-south1.run.app",
  "worker-src 'self' blob:",
  "frame-src 'self' https://neev-491312.firebaseapp.com https://accounts.google.com https://*.razorpay.com",
  "form-action 'self' https://*.razorpay.com",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  images: { 
    remotePatterns: [{ protocol: 'https', hostname: 'storage.googleapis.com' }],
    unoptimized: true,
  },
  experimental: { serverComponentsExternalPackages: ['sharp'] },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: SELF_ONLY },
        { key: 'Content-Security-Policy-Report-Only', value: WATCHED },
        // every neevv.in address must use HTTPS, subdomains included
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
};

module.exports = nextConfig;
