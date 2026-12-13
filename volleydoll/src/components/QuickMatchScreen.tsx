"use client";
// ============ Setup partita singola ============
import { useMemo, useState } from "react";
import { useGame } from "@/store";
import { CPU_TEAMS, generateCpuDoll } from "@/game/names";
import type { Difficulty, MatchConfig, TeamDef } from "@/game/types";
import { RNG } from "@/game/rng";
import { Sound } from "@/game/audio";

export default function QuickMatchScreen() {
  const save = useGame((s) => s.save);
  const go = useGame((s) => s.go);
  const startMatch = useGame((s) => s.startMatch);
  const updateSave = useGame((s) => s.updateSave);

  const [playersPerTeam, setPlayers] = useState<1 | 2>(2);
  const [difficulty, setDifficulty] = useState<Difficulty>(save.difficulty);
  const [oppIdx, setOppIdx] = useState(0);
  const [teamName, setTeamName] = useState(save.teamName);

  const opponent: TeamDef = CPU_TEAMS[oppIdx % CPU_TEAMS.length];

  const start = () => {
    const rng = new RNG(Date.now() % 100000 + 7);
    const oppDolls = Array.from({ length: playersPerTeam }, () =>
      generateCpuDoll(rng, [opponent.color, opponent.color2]),
    );
    const userDolls = playersPerTeam === 2 ? [save.me, save.partner] : [save.me];
    const config: MatchConfig = {
      mode: "singola",
      playersPerTeam,
      difficulty,
      setsToWin: 3,
      userTeamName: teamName || "Le Stelle Rosa",
      userDolls,
      opponentTeamName: opponent.name,
      opponentDolls: oppDolls,
      userFace: save.userFace ?? null,
    };
    updateSave({ teamName: config.userTeamName, difficulty });
    Sound.play("whistle");
    startMatch({ config, opponent, afterMatch: "quick" });
  };

  const oppList = useMemo(() => CPU_TEAMS.slice(0, 12), []);

  return (
    <div className="screen-scroll">
      <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("home")}>
        ← Menu
      </button>
      <h2 className="section">Partita singola</h2>

      <div className="panel setup-card">
        <div className="field">
          <label style={{ fontSize: 13.5, fontWeight: 700, color: "#d9d0f0" }}>Nome della tua squadra</label>
          <input type="text" value={teamName} maxLength={22} onChange={(e) => setTeamName(e.target.value)} />
        </div>

        <div className="ctrl-row">
          <label>Formato</label>
          <div className="seg">
            <div className={"opt" + (playersPerTeam === 1 ? " sel" : "")} onClick={() => setPlayers(1)}>
              1 vs 1<br />
              <span className="muted">duello puro</span>
            </div>
            <div className={"opt" + (playersPerTeam === 2 ? " sel" : "")} onClick={() => setPlayers(2)}>
              2 vs 2<br />
              <span className="muted">con la compagna CPU</span>
            </div>
          </div>
        </div>

        <div className="ctrl-row">
          <label>Difficoltà degli avversari</label>
          <div className="seg">
            {(["facile", "normale", "difficile"] as Difficulty[]).map((d) => (
              <div key={d} className={"opt" + (difficulty === d ? " sel" : "")} onClick={() => setDifficulty(d)}>
                {d === "facile" ? "Facile 🌱" : d === "normale" ? "Normale 🔥" : "Difficile 💀"}
              </div>
            ))}
          </div>
        </div>

        <div className="ctrl-row">
          <label>Squadra avversaria</label>
          <div className="swatches" style={{ gap: 8 }}>
            {oppList.map((t, i) => (
              <div
                key={t.id}
                title={t.name}
                className={"swatch" + (oppIdx % CPU_TEAMS.length === i ? " sel" : "")}
                style={{ background: `linear-gradient(135deg, ${t.color} 50%, ${t.color2} 50%)`, width: 36, height: 36 }}
                onClick={() => {
                  Sound.play("ui");
                  setOppIdx(i);
                }}
              />
            ))}
          </div>
        </div>

        <div className="vs-card">
          <div className="vs-team">
            <div className="vs-dot" style={{ background: save.me.outfit.jersey }} />
            <div className="vs-name">{teamName || "Le Stelle Rosa"}</div>
            <div className="vs-tag">
              {playersPerTeam === 2 ? `${save.me.name} e ${save.partner.name}` : save.me.name}
            </div>
          </div>
          <div className="vs-x">VS</div>
          <div className="vs-team">
            <div className="vs-dot" style={{ background: opponent.color }} />
            <div className="vs-name">{opponent.name}</div>
            <div className="vs-tag">forza {opponent.strength}</div>
          </div>
        </div>

        <button className="btn big" style={{ width: "100%" }} onClick={start}>
          🏐 Inizia la partita!
        </button>
        <p className="muted" style={{ textAlign: "center" }}>
          Best of 5, set a 25 punti (tie-break a 15), regole FIVB.
        </p>
      </div>
      <div style={{ height: 10 }} />
    </div>
  );
}
