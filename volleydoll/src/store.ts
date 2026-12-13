// ============ Store globale dell'app (zustand) ============
"use client";
import { create } from "zustand";
import type { DollConfig, Difficulty, HudState, MatchConfig, TeamDef } from "./game/types";
import { loadSave, persistSave, defaultSave, type SaveData } from "./game/save";

export type Screen = "home" | "editor" | "quick" | "champ" | "match" | "howto" | "facecam" | "mirror";

export interface MatchContext {
  config: MatchConfig;
  opponent: TeamDef | null; // squadra avversaria (per colori)
  champKey?: string; // chiave bracket se campionato
  afterMatch: "quick" | "champ";
}

interface GameStore {
  screen: Screen;
  save: SaveData;
  hud: HudState | null;
  matchCtx: MatchContext | null;
  matchResult: { userWon: boolean; setScores: string[]; setsA: number; setsB: number } | null;
  editorSlot: 0 | 1; // 0 = bambola utente, 1 = compagna
  touchMode: boolean;
  matchSeq: number; // incrementa a ogni partita: forza il remount

  go: (s: Screen) => void;
  updateSave: (patch: Partial<SaveData>) => void;
  setDoll: (slot: 0 | 1, doll: DollConfig) => void;
  setHud: (h: HudState) => void;
  startMatch: (ctx: MatchContext) => void;
  endMatch: (r: { userWon: boolean; setScores: string[]; setsA: number; setsB: number }) => void;
  clearMatchResult: () => void;
  setEditorSlot: (s: 0 | 1) => void;
  setTouchMode: (v: boolean) => void;
  setDifficulty: (d: Difficulty) => void;
}

export const useGame = create<GameStore>((set, get) => ({
  screen: "home",
  save: defaultSave(),
  hud: null,
  matchCtx: null,
  matchResult: null,
  editorSlot: 0,
  touchMode: false,
  matchSeq: 0,

  go: (s) => set({ screen: s }),

  updateSave: (patch) => {
    const save = { ...get().save, ...patch };
    persistSave(save);
    set({ save });
  },

  setDoll: (slot, doll) => {
    const save = { ...get().save };
    if (slot === 0) save.me = doll;
    else save.partner = doll;
    persistSave(save);
    set({ save });
  },

  setHud: (h) => set({ hud: h }),

  startMatch: (ctx) =>
    set((s) => ({
      matchCtx: ctx,
      matchResult: null,
      hud: null,
      screen: "match",
      matchSeq: s.matchSeq + 1,
    })),

  endMatch: (r) => {
    // aggiorna i record
    const save = { ...get().save };
    save.records = {
      ...save.records,
      wins: save.records.wins + (r.userWon ? 1 : 0),
      losses: save.records.losses + (r.userWon ? 0 : 1),
    };
    persistSave(save);
    set({ matchResult: r, save });
  },

  clearMatchResult: () => set({ matchResult: null }),

  setEditorSlot: (s) => set({ editorSlot: s }),

  setTouchMode: (v) => set({ touchMode: v }),

  setDifficulty: (d) => {
    const save = { ...get().save, difficulty: d };
    persistSave(save);
    set({ save });
  },
}));
