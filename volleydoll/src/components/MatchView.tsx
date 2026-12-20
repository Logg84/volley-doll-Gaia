"use client";
// ============ Schermata di gioco: canvas + HUD + overlay ============
import { useEffect, useRef, useState } from "react";
import { useGame } from "@/store";
import { GameEngine } from "@/game/engine";
import TouchControls from "./TouchControls";
import MotionCam from "./MotionCam";
import TvCast from "./TvCast";
import { playRound, advanceBracket, teamById, teamName, userAlive } from "@/game/championship";
import type { MatchResult } from "@/game/types";
import { RNG } from "@/game/rng";
import { Sound } from "@/game/audio";

export default function MatchView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [paused, setPaused] = useState(false);
  const matchCtx = useGame((s) => s.matchCtx);
  const matchResult = useGame((s) => s.matchResult);
  const hud = useGame((s) => s.hud);
  const go = useGame((s) => s.go);
  const endMatch = useGame((s) => s.endMatch);
  const save = useGame((s) => s.save);
  const updateSave = useGame((s) => s.updateSave);
  const startMatch = useGame((s) => s.startMatch);
  const touchMode = useGame((s) => s.touchMode);
  const [, forceRender] = useState(0);
  const [fs, setFs] = useState(false);
  const [motionOn, setMotionOn] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  // pausa automatica quando l'app passa in secondo piano (selettore di trasmissione,
  // chiamata, cambio app): al ritorno compare il pannello "Pausa" con "Continua"
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden" || pausedRef.current) return;
      setPaused(true);
      engineRef.current?.setPaused(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);
  // pannello TV aperto: partita ferma, riprende alla chiusura (se non era già in pausa)
  const pauseForTv = (open: boolean) => {
    if (open) engineRef.current?.setPaused(true);
    else if (!pausedRef.current) engineRef.current?.setPaused(false);
  };

  // schermo intero (utile col telefono “trasmesso” alla TV)
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const canFs = typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
  // Orizzontale riempie la TV in mirroring: dove il browser lo consente (Android,
  // solo in schermo intero) blocca l'orientamento; su iPhone resta la rotazione manuale.
  const lockLandscape = (on: boolean) => {
    const o = (typeof screen !== "undefined" ? screen.orientation : undefined) as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    try {
      if (on) void o?.lock?.("landscape")?.catch(() => {});
      else o?.unlock?.();
    } catch {
      /* non supportato */
    }
  };
  const toggleFs = () => {
    if (document.fullscreenElement) {
      lockLandscape(false);
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement
        .requestFullscreen?.()
        .then(() => lockLandscape(true))
        .catch(() => {});
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matchCtx) return;
    const engine = new GameEngine();
    engineRef.current = engine;
    engine.attach(canvas, matchCtx.config, {
      onHud: (h) => useGame.getState().setHud(h),
      onMatchEnd: (r) => {
        endMatch(r);
        forceRender((n) => n + 1);
      },
    });
    Sound.resume();
    // hook di debug per i test automatici
    (window as unknown as { __vdEngine?: GameEngine }).__vdEngine = engine;
    return () => {
      delete (window as unknown as { __vdEngine?: GameEngine }).__vdEngine;
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!matchCtx) {
    return (
      <div className="match-root" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <button className="btn" onClick={() => go("home")}>← Torna al menu</button>
      </div>
    );
  }

  const { config, opponent } = matchCtx;
  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    engineRef.current?.setPaused(next);
    Sound.play("ui");
  };

  // applica il risultato al campionato
  const applyChampResult = (userWon: boolean, setScores: string[], setsA: number, setsB: number) => {
    const champ = save.championship;
    if (!champ) return;
    const rng = new RNG(Date.now() % 100000 + 3);
    const userResult: MatchResult = {
      aId: champ.teamId,
      bId: "opp",
      setsA: setsA,
      setsB: setsB,
      setScores,
      played: true,
    };
    let next = champ;
    if (champ.phase === "gironi") {
      next = playRound(champ, userResult, rng);
    } else {
      next = advanceBracket(champ, userResult, rng);
      // se l'utente è eliminato, simula i turni restanti finché serve
      let guard = 0;
      while (next.phase !== "done" && !userAlive(next) && guard < 6) {
        next = advanceBracket(next, null, rng);
        guard++;
      }
      if (next.phase !== "done" && !userAlive(next)) {
        // simula comunque la finale
        next = advanceBracket(next, null, rng);
      }
    }
    updateSave({ championship: next });
  };

  const result = matchResult;
  const serveMode = !!hud && hud.phase === "await-serve" && hud.serveTeam === "A" && hud.serveAiming;

  return (
    <div className="match-root">
      <canvas ref={canvasRef} className="game-canvas" />

      {/* ---------- HUD ---------- */}
      {hud && !result && (
        <>
          <div className="hud-top">
            <div className="scoreboard">
              <div className="sb-team a">
                {hud.serveTeam === "A" && <span className="serve-ind" />}
                {config.userTeamName}
              </div>
              <div className="sb-score">
                {hud.scoreA}
                <span style={{ opacity: 0.4, fontSize: 16 }}>–</span>
                {hud.scoreB}
              </div>
              <div className="sb-team b">
                {config.opponentTeamName}
                {hud.serveTeam === "B" && <span className="serve-ind" />}
              </div>
            </div>
            <div className="sets-dots">
              Set {hud.setNumber}
              {hud.isTieBreak ? " (tie-break)" : ""}
              <span style={{ display: "flex", gap: 2, marginLeft: 4, alignItems: "center" }}>
                {[0, 1, 2].map((i) => (
                  <span key={"a" + i} className={"set-dot" + (i < hud.setsA ? " a" : "")} />
                ))}
                <span style={{ opacity: 0.5, margin: "0 2px" }}>·</span>
                {[0, 1, 2].map((i) => (
                  <span key={"b" + i} className={"set-dot" + (i < hud.setsB ? " b" : "")} />
                ))}
              </span>
              {hud.setScores.length > 0 && (
                <span style={{ marginLeft: 6, opacity: 0.85 }}>{hud.setScores.join(" ")}</span>
              )}
            </div>
          </div>

          {hud.phase === "rally" && (
            <div className="touch-counter">
              {[0, 1, 2].map((i) => (
                <span key={i} className={"touch-dot" + (i < hud.touchesLeft ? " on" : "")} />
              ))}
            </div>
          )}

          {(hud.banner || hud.phase === "await-serve") && (
            <div className="banner">
              <div className="b-main">{hud.banner || (serveMode ? "Tocca a te!" : "Pronti…")}</div>
              {hud.bannerSub && <div className="b-sub">{hud.bannerSub}</div>}
              {serveMode && !hud.banner && (
                <div className="b-sub">
                  {motionOn
                    ? "Braccia in alto per caricare la battuta, abbassale per servire — il corpo punta il colpo"
                    : touchMode
                      ? "Tieni premuto BATTUTA per caricare"
                      : "Tieni premuto L o Spazio per caricare la battuta, mira con WASD"}
                </div>
              )}
            </div>
          )}

          {serveMode && (
            <div className="serve-power">
              <div className="sp-track">
                <div className="sp-fill" style={{ width: `${Math.round(hud.powerMeter * 100)}%` }} />
              </div>
              <div className="sp-label">Potenza battuta — mira con le direzioni</div>
            </div>
          )}

          {!touchMode && !paused && !motionOn && (
            <div className="hint-strip">
              <b>WASD</b> muovi · <b>J</b> bagher · <b>K</b> palleggio · <b>L</b> schiacciata ·{" "}
              <b>Shift</b> scivolata · <b>Spazio</b> salto
              <br />
              Tieni una <b>direzione</b> mentre colpisci per mirare (avanti = oltre rete, indietro = pallonetto)
            </div>
          )}

          <button className="btn-pause" onClick={togglePause} title="Pausa">
            ⏸
          </button>
          {canFs && (
            <button
              className="btn-pause fs"
              onClick={toggleFs}
              title={fs ? "Esci dallo schermo intero" : "Schermo intero (ideale sulla TV)"}
            >
              [ ]
            </button>
          )}
          <TvCast
            onOpenChange={pauseForTv}
            getCanvas={() => canvasRef.current}
            score={
              hud
                ? {
                    a: config.userTeamName, b: config.opponentTeamName,
                    sa: hud.scoreA, sb: hud.scoreB, seta: hud.setsA, setb: hud.setsB,
                    set: hud.setNumber, serve: hud.serveTeam, banner: hud.banner,
                    sub: hud.bannerSub,
                  }
                : null
            }
          />
          <button
            className={"btn-pause cam" + (motionOn ? " on" : "")}
            onClick={() => setMotionOn((v) => !v)}
            title="Modalità Telecamera: gioca col corpo (richiede fotocamera)"
          >
            CAM
          </button>

          {touchMode && !motionOn && engineRef.current && !paused && !result && (
            <TouchControls input={engineRef.current.input} serveMode={serveMode} />
          )}

          {motionOn && engineRef.current && !paused && !result && (
            <MotionCam input={engineRef.current.input} onClose={() => setMotionOn(false)} />
          )}
        </>
      )}

      {/* ---------- pausa ---------- */}
      {paused && !result && (
        <div className="overlay">
          <div className="panel overlay-card">
            <div className="result-title" style={{ fontSize: 34 }}>Pausa</div>
            <p className="muted">
              {config.userTeamName} {hud?.setsA ?? 0}–{hud?.setsB ?? 0} {config.opponentTeamName}
              {hud && hud.setScores.length > 0 ? ` (${hud.setScores.join(", ")})` : ""}
            </p>
            <button className="btn big" onClick={togglePause}>▶ Continua</button>
            <button className="btn ghost" onClick={() => { go("home"); }}>🏠 Abbandona la partita</button>
          </div>
        </div>
      )}

      {/* ---------- fine partita ---------- */}
      {result && (
        <div className="overlay">
          {result.userWon && <Confetti />}
          <div className="panel overlay-card">
            <div className={"result-title " + (result.userWon ? "win" : "lose")}>
              {result.userWon ? "🎉 Vittoria!" : "😔 Sconfitta"}
            </div>
            <div className="set-scores-line">
              {result.setScores.map((s, i) => (
                <span key={i} className="set-score-chip">
                  Set {i + 1}: {s}
                </span>
              ))}
            </div>
            <p style={{ fontWeight: 800, fontSize: 17 }}>
              {config.userTeamName} {result.setsA} – {result.setsB} {config.opponentTeamName}
            </p>

            {matchCtx.afterMatch === "quick" ? (
              <>
                <button
                  className="btn big"
                  onClick={() => {
                    const ctx = { ...matchCtx, config: { ...config } };
                    Sound.play("whistle");
                    startMatch(ctx);
                  }}
                >
                  🔁 Rivincita
                </button>
                <button className="btn ghost" onClick={() => go("home")}>🏠 Menu</button>
              </>
            ) : (
              <>
                <button
                  className="btn big teal"
                  onClick={() => {
                    applyChampResult(result.userWon, result.setScores, result.setsA, result.setsB);
                    go("champ");
                  }}
                >
                  🏆 Continua il campionato
                </button>
                <button className="btn ghost" onClick={() => { go("home"); }}>🏠 Menu (il risultato è salvato)</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* indicatore squadra avversaria (solo desktop: su mobile è già nel tabellone) */}
      {opponent && !result && !touchMode && (
        <div
          style={{
            position: "absolute",
            bottom: 12,
            right: 12,
            background: opponent.color,
            color: "#fff",
            padding: "6px 14px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 800,
            zIndex: 5,
            textShadow: "0 1px 3px rgba(0,0,0,0.5)",
          }}
        >
          {opponent.name}
        </div>
      )}
    </div>
  );
}

function Confetti() {
  const pieces = Array.from({ length: 60 }, (_, i) => i);
  const colors = ["#ff5ea8", "#ffb43a", "#45d9c5", "#8b5cf6", "#ffe45c", "#7ed957"];
  return (
    <>
      {pieces.map((i) => {
        const left = Math.random() * 100;
        const dur = 2.2 + Math.random() * 2.5;
        const delay = Math.random() * 1.2;
        const size = 6 + Math.random() * 8;
        return (
          <div
            key={i}
            className="confetti"
            style={{
              left: `${left}vw`,
              background: colors[i % colors.length],
              animationDuration: `${dur}s`,
              animationDelay: `${delay}s`,
              width: size,
              height: size * 1.6,
              transform: `rotate(${Math.random() * 360}deg)`,
            }}
          />
        );
      })}
    </>
  );
}

// riferimento ai nomi squadra per debug visivo
void teamById;
void teamName;
