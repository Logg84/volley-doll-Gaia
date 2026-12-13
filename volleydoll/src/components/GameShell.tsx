"use client";
// ============ Router principale delle schermate ============
import { useEffect } from "react";
import { useGame } from "@/store";
import MenuBackground from "./MenuBackground";
import BgmPlayer from "./BgmPlayer";
import HomeScreen from "./HomeScreen";
import EditorScreen from "./EditorScreen";
import QuickMatchScreen from "./QuickMatchScreen";
import ChampionshipScreen from "./ChampionshipScreen";
import MatchView from "./MatchView";
import HowToScreen from "./HowToScreen";
import FaceCamScreen from "./FaceCamScreen";
import MirrorScreen from "./MirrorScreen";
import { Sound } from "@/game/audio";
import { loadSave } from "@/game/save";

export default function GameShell() {
  const screen = useGame((s) => s.screen);
  const go = useGame((s) => s.go);
  const matchSeq = useGame((s) => s.matchSeq);

  // carica il salvataggio reale appena siamo nel browser
  useEffect(() => {
    const loaded = loadSave();
    const cur = useGame.getState().save;
    if (cur.records.wins === 0 && cur.records.losses === 0 && cur.records.titles === 0) {
      useGame.setState({ save: { ...loaded } });
    }
  }, []);

  // abilita l'audio al primo tocco e rileva touch
  useEffect(() => {
    const resume = () => Sound.resume();
    window.addEventListener("pointerdown", resume, { once: true });
    window.addEventListener("keydown", resume, { once: true });

    const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    const small = window.matchMedia("(max-width: 900px)").matches;
    if (touch && small) useGame.getState().setTouchMode(true);
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    };
  }, []);

  // tasto ESC / indietro
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !["match", "home", "facecam", "mirror"].includes(screen)) go("home");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, go]);

  return (
    <div id="game-root">
      <BgmPlayer />
      {screen !== "match" && screen !== "editor" && <MenuBackground />}
      <div className="app-bg" />
      <div className="screen-content" style={{ position: "fixed", inset: 0, zIndex: 2 }}>
        {screen === "home" && <HomeScreen />}
        {screen === "editor" && <EditorScreen />}
        {screen === "quick" && <QuickMatchScreen />}
        {screen === "champ" && <ChampionshipScreen />}
        {screen === "howto" && <HowToScreen />}
        {screen === "facecam" && <FaceCamScreen />}
        {screen === "mirror" && <MirrorScreen />}
        {screen === "match" && <MatchView key={matchSeq} />}
      </div>
    </div>
  );
}
