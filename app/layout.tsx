import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/Providers/Providers";
import { BRAND } from "@/utils/brand";
// Poppins from node_modules (self-hosted with the app, works offline).
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "./globals.css";

// Icons come from app/icon.svg, app/favicon.ico, app/apple-icon.png and app/opengraph-image.png
// (made by scripts/brand-icons.mjs); the manifest from app/manifest.ts.
export const metadata: Metadata = {
  title: {
    default: `${BRAND.name} · ${BRAND.tagline}`,
    template: `%s · ${BRAND.name}`,
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  // Absolute URLs for the link preview image.
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  openGraph: { siteName: BRAND.name, title: `${BRAND.name} · ${BRAND.tagline}`, description: BRAND.description },
};

export const viewport: Viewport = {
  themeColor: BRAND.color,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
