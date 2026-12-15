import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { CookieBanner } from "@/components/cookie-banner";
import { ThemeProvider } from "@/components/theme-provider";
import { Traffic } from "@/components/traffic";
import { publicEnv } from "@/lib/env";
import { THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
  title: { default: "Heardex", template: "%s · Heardex" },
  description: "Social listening and product intelligence for software teams.",
  // The app is private: only the public pages (landing, product, docs, blog, alternatives, legal) opt in to indexing.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Content may extend under the notch; the top bar and body pad by the safe-area insets.
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#050506" },
  ],
};

// Reads nothing from the request (no cookies, headers or nonce), so public pages can be built once and cached. The
// time zone is provided by the app's own layouts; the theme script is ours, allowed by its hash (src/lib/csp.ts).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <head>
        {/* Before paint. next-themes' own copy is switched off below (its text changes with bundling, ours doesn't). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange scriptProps={{ type: "text/plain" }}>
          {children}
          <CookieBanner />
          <Traffic />
        </ThemeProvider>
      </body>
    </html>
  );
}
