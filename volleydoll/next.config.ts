import type { NextConfig } from "next";

// NEXT_EXPORT=1 npm run build → esport statico (cartella out/) per la pubblicazione.
// Senza la variabile il comportamento resta invariato (dev / build SSR / next start).
// Nota: l'export statico non supporta cacheComponents/partialPrefetching (Next 16).
const isExport = process.env.NEXT_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(isExport
    ? { output: "export" as const, images: { unoptimized: true } }
    : { cacheComponents: true, partialPrefetching: true }),
};

export default nextConfig;
