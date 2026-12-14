import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The browser Supabase client (login, sign-up, log-out) talks to the project URL.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseWs = supabaseUrl.replace(/^https:/, "wss:");

// Static CSP (no nonces): pages like /auth/login are prerendered, and a
// nonce-based CSP would force every page to render dynamically.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Recipe photos are shown through signed Supabase Storage URLs.
  `img-src 'self' blob: data: ${supabaseUrl}`.trim(),
  "font-src 'self'",
  `connect-src 'self' ${supabaseUrl} ${supabaseWs}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // The microphone is allowed for the app's own pages only (voice input in
    // the chat); every other origin, including embedded frames, stays blocked.
    value: "camera=(), microphone=(self), geolocation=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    // Recipe import uploads a photo or PDF (at most 4 MB, see
    // lib/import-limits.ts) through a server action; chat voice messages are
    // smaller (lib/voice-limits.ts). The extra 0.4 MB covers
    // the form encoding and still stays under Vercel's 4.5 MB request limit.
    serverActions: { bodySizeLimit: "4.4mb" },
    agentUpgrade: "security",
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
