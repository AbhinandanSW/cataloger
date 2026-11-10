import type { Metadata } from "next";
import { Providers } from "@/components/Providers/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Flipbook Studio",
    template: "%s · Flipbook Studio",
  },
  description: "Turn PDF catalogs into interactive, shoppable flipbooks.",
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
