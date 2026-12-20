// Collegamento telefono → TV senza account: la TV apre /tv, mostra un codice di 4
// lettere; il telefono lo inserisce e invia il video del gioco (WebRTC, tramite il
// servizio di segnalazione pubblico gratuito di PeerJS) più il punteggio.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"; // senza lettere ambigue (I, L, O)
export const CODE_LEN = 4;
export const newCode = () =>
  Array.from({ length: CODE_LEN }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
export const cleanCode = (s: string) =>
  s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, CODE_LEN);
export const peerIdFor = (code: string) => `volleydolls-tv-${cleanCode(code)}`;

export interface TvScore {
  a: string; b: string; // nomi squadre
  sa: number; sb: number; // punti
  seta: number; setb: number; // set vinti
  set: number; serve: "A" | "B";
  banner: string; sub: string;
}

// Server di segnalazione: di default quello pubblico gratuito di PeerJS. Per usarne
// uno proprio basta salvare "host:porta" in localStorage["vd-peer-server"] (anche in test).
export function peerOptions(): { host?: string; port?: number; path?: string; secure?: boolean } {
  try {
    const v = localStorage.getItem("vd-peer-server");
    if (!v) return {};
    const [host, port] = v.split(":");
    return { host, port: Number(port) || 9000, path: "/", secure: false };
  } catch {
    return {};
  }
}
