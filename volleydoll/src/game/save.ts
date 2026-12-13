// ============ Persistenza salvataggi (localStorage) ============
import type { DollConfig, Difficulty, ChampState } from "./types";
import { defaultDoll, defaultPartner } from "./names";

const KEY = "volleydolls.save.v1";
// migrazione una-tantum: la musica di sottofondo è stata tolta su richiesta
// ("per ora"): viene spenta ANCHE nei salvataggi esistenti che la avevano
// attiva. Il toggle in home resta: si può riattivare quando si vuole.
const MUSIC_OFF_FLAG = "volleydolls.music-off.v1";

export interface SaveData {
  me: DollConfig;
  partner: DollConfig;
  teamName: string;
  difficulty: Difficulty;
  sound: boolean;
  music: boolean;
  records: { wins: number; losses: number; titles: number; points: number };
  championship: ChampState | null;
  userFace?: string | null; // dataURL JPEG del viso catturato (foto-volto)
}

export function defaultSave(): SaveData {
  return {
    me: defaultDoll("Luna"),
    partner: defaultPartner(),
    teamName: "Le Stelle Rosa",
    difficulty: "normale",
    sound: true,
    music: false, // musica di sottofondo: tolta su richiesta (default spento)
    records: { wins: 0, losses: 0, titles: 0, points: 0 },
    championship: null,
  };
}

export function loadSave(): SaveData {
  if (typeof window === "undefined") return defaultSave();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    const data: SaveData = {
      ...base,
      ...parsed,
      me: { ...base.me, ...(parsed.me ?? {}) },
      partner: { ...base.partner, ...(parsed.partner ?? {}) },
      records: { ...base.records, ...(parsed.records ?? {}) },
    };
    // spegne la musica UNA volta sola anche nei salvataggi vecchi (richiesta
    // utente): poi il toggle in home comanda di nuovo normalmente
    try {
      if (!window.localStorage.getItem(MUSIC_OFF_FLAG)) {
        window.localStorage.setItem(MUSIC_OFF_FLAG, "1");
        if (data.music) {
          data.music = false;
          persistSave(data);
        }
      }
    } catch {
      // localStorage non disponibile: ignora
    }
    return data;
  } catch {
    return defaultSave();
  }
}

export function persistSave(data: SaveData) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // spazio esaurito: ignora
  }
}
