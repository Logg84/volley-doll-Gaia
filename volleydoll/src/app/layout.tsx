import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  title: "VolleyDolls – Pallavolo delle Bambole",
  description:
    "Gioco di pallavolo 3D con bambole personalizzabili: partite 1vs1 e 2vs2, regole FIVB, campionato a 16 squadre.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#241d42",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
