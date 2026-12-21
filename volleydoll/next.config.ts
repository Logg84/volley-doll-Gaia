import type { NextConfig } from "next";

// NEXT_EXPORT=1 npm run build → esport statico (cartella out/) per la pubblicazione.
// Senza la variabile il comportamento resta invariato (dev / build SSR / next start).
// Nota: l'export statico non supporta cacheComponents/partialPrefetching (Next 16).
const isExport = process.env.NEXT_EXPORT === "1";

// Versione mostrata nel menu: permette di capire quale build è installata (app o sito).
const BUILD = `${(process.env.GITHUB_SHA ?? "dev").slice(0, 7)} · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD: BUILD },
  ...(isExport
    ? { output: "export" as const, images: { unoptimized: true } }
    : { cacheComponents: true, partialPrefetching: true }),
};

export default nextConfig;
