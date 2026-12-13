"use client";
// ============ Campionato: gironi, tabellone, finale ============
import { useMemo } from "react";
import { useGame } from "@/store";
import type { ChampState, MatchConfig, MatchResult, TeamDef } from "@/game/types";
import {
  newChampionship,
  teamById,
  teamName,
  userMatchThisRound,
  bracketPairing,
  userAlive,
  rankGroupDisplay,
  PHASE_LABEL,
} from "@/game/championship";
import { generateCpuDoll } from "@/game/names";
import { RNG } from "@/game/rng";
import { Sound } from "@/game/audio";

function GroupTable({ state, group, label }: { state: ChampState; group: string[]; label: string }) {
  const ranked = rankGroupDisplay(state, group);
  return (
    <div className="group-card">
      <h3>Girone {label}</h3>
      <table className="league">
        <thead>
          <tr>
            <th>Squadra</th>
            <th>Pt</th>
            <th>G</th>
            <th>SV</th>
            <th>SP</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((id) => {
            const r = state.groupResults[id];
            return (
              <tr key={id} className={id === state.teamId ? "user" : ""}>
                <td>
                  <span
                    style={{
                      display: "inline-block",
                      width: 9,
                      height: 9,
                      borderRadius: 3,
                      background: teamById(state, id).color,
                      marginRight: 6,
                    }}
                  />
                  {teamName(state, id)}
                </td>
                <td>{r.points}</td>
                <td>{r.played}</td>
                <td>{r.setsWon}</td>
                <td>{r.setsLost}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="muted" style={{ marginTop: 4, fontSize: 11 }}>
        Pt: 3 vittoria netta · 2 vittoria 3-2 · 1 sconfitta 2-3
      </div>
    </div>
  );
}

function MatchSlot({
  state,
  k,
  label,
}: {
  state: ChampState;
  k: string;
  label: string;
}) {
  const m = state.bracket[k];
  if (!m || !m.aId) {
    return (
      <div className="bracket-slot">
        <div className="muted">{label}</div>
      </div>
    );
  }
  const played = m.played;
  const aWin = played && m.setsA > m.setsB;
  const bWin = played && m.setsB > m.setsA;
  const next =
    !played && (m.aId === state.teamId || m.bId === state.teamId) && userAlive(state);
  return (
    <div className={"bracket-slot" + (next ? " next" : "")}>
      <div className="muted" style={{ fontSize: 11 }}>
        {label}
      </div>
      <div className={"bt" + (aWin ? " winner" : "")}>
        <span className="nm">{teamName(state, m.aId)}</span>
        <span className="sc">{played ? m.setsA : ""}</span>
      </div>
      <div className={"bt" + (bWin ? " winner" : "")}>
        <span className="nm">{teamName(state, m.bId)}</span>
        <span className="sc">{played ? m.setsB : ""}</span>
      </div>
    </div>
  );
}

export default function ChampionshipScreen() {
  const save = useGame((s) => s.save);
  const go = useGame((s) => s.go);
  const updateSave = useGame((s) => s.updateSave);
  const startMatch = useGame((s) => s.startMatch);

  const state = save.championship;

  const startNew = () => {
    const s = newChampionship(
      save.teamName || "Le Stelle Rosa",
      save.me.outfit.jersey,
      save.me.outfit.jerseyAccent,
    );
    updateSave({ championship: s });
    Sound.play("whistle");
  };

  const abandon = () => {
    if (window.confirm("Vuoi abbandonare il campionato in corso?")) {
      updateSave({ championship: null });
    }
  };

  const nextUserMatch = useMemo(() => {
    if (!state) return null;
    if (state.phase === "gironi") {
      const m = userMatchThisRound(state);
      return m ? { aId: m[0], bId: m[1], key: "" } : null;
    }
    if (state.phase === "done") return null;
    return bracketPairing(state);
  }, [state]);

  const playUserMatch = () => {
    if (!state || !nextUserMatch) return;
    const oppId = nextUserMatch.aId === state.teamId ? nextUserMatch.bId : nextUserMatch.aId;
    const oppTeam = teamById(state, oppId);
    // bambole avversarie deterministiche per squadra
    const seed = oppId.split("").reduce((a, c) => a + c.charCodeAt(0) * 31, 11) + state.season * 997;
    const rng = new RNG(seed);
    const oppDolls = [generateCpuDoll(rng, [oppTeam.color, oppTeam.color2]), generateCpuDoll(rng, [oppTeam.color, oppTeam.color2])];
    const config: MatchConfig = {
      mode: "campionato",
      playersPerTeam: 2,
      difficulty: save.difficulty,
      setsToWin: 3,
      userTeamName: teamName(state, state.teamId),
      userDolls: [save.me, save.partner],
      opponentTeamName: oppTeam.name,
      opponentDolls: oppDolls,
      userFace: save.userFace ?? null,
    };
    Sound.play("whistle");
    startMatch({ config, opponent: oppTeam, afterMatch: "champ", champKey: nextUserMatch.key });
  };

  // ---------- niente campionato: introduzione ----------
  if (!state) {
    return (
      <div className="screen-scroll">
        <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("home")}>
          ← Menu
        </button>
        <h2 className="section">🏆 Campionato VolleyDolls</h2>
        <div className="panel setup-card" style={{ maxWidth: 620 }}>
          <p style={{ lineHeight: 1.7, fontSize: 14.5 }}>
            16 squadre si sfidano per il titolo! <b>4 gironi da 4</b> con formula all&apos;italiana
            (3 giornate), poi <b>ottavi, quarti, semifinali</b> e la grande <b>finale</b>. Le altre
            partite vengono simulate dal computer; le tue si giocano in campo, in 2 vs 2 con la tua
            compagna personalizzata.
          </p>
          <p className="muted">
            Squadra: <b style={{ color: "#ffb43a" }}>{save.teamName || "Le Stelle Rosa"}</b> — puoi
            cambiarla nel setup della partita singola, e cambiare le bambole nel Camerino.
          </p>
          <button className="btn big teal" style={{ width: "100%" }} onClick={startNew}>
            🎉 Inizia il campionato!
          </button>
        </div>
        <div style={{ height: 10 }} />
      </div>
    );
  }

  // ---------- campionato in corso / concluso ----------
  const champion = state.champion ? teamById(state, state.champion) : null;
  const userChampion = state.champion === state.teamId;

  return (
    <div className="screen-scroll">
      <div className="row" style={{ justifyContent: "space-between", width: "min(1060px,96vw)" }}>
        <button className="btn ghost" onClick={() => go("home")}>← Menu</button>
        <div className="row">
          <span className="record-chip">{PHASE_LABEL[state.phase]}</span>
          {state.phase === "gironi" && (
            <span className="record-chip">Giornata {Math.min(3, state.groupRoundPlayed + 1)} di 3</span>
          )}
          {state.phase !== "done" && (
            <button className="btn ghost" style={{ padding: "6px 14px", fontSize: 13 }} onClick={abandon}>
              Abbandona
            </button>
          )}
        </div>
      </div>

      <h2 className="section">🏆 Campionato VolleyDolls</h2>

      {state.phase === "done" && (
        <div className="panel next-match-card" style={{ borderColor: userChampion ? "#ffb43a" : undefined }}>
          <div className="result-title win" style={{ fontSize: 34 }}>
            {userChampion ? "👑 CAMPIONESSE!" : "Campionato concluso"}
          </div>
          {champion && (
            <p style={{ fontSize: 16 }}>
              La squadra <b>{champion.name}</b> ha vinto il titolo
              {userChampion ? " — che impresa!" : "."}
            </p>
          )}
          <div className="row">
            <button
              className="btn teal"
              onClick={() => {
                updateSave({
                  championship: null,
                  records: {
                    ...save.records,
                    titles: save.records.titles + (userChampion ? 1 : 0),
                  },
                });
                Sound.play("matchwin");
              }}
            >
              🗄 Archivia e ricomincia
            </button>
          </div>
        </div>
      )}

      {state.phase !== "done" && nextUserMatch && userAlive(state) && (
        <div className="panel next-match-card">
          <h2 className="section" style={{ margin: 0 }}>
            {state.phase === "gironi" ? "Prossima partita del girone" : "Il tuo turno nel tabellone"}
          </h2>
          <div className="vs-card" style={{ width: "100%" }}>
            <div className="vs-team">
              <div className="vs-dot" style={{ background: teamById(state, state.teamId).color }} />
              <div className="vs-name">{teamName(state, state.teamId)}</div>
              <div className="vs-tag">{save.me.name} e {save.partner.name}</div>
            </div>
            <div className="vs-x">VS</div>
            <div className="vs-team">
              <div className="vs-dot" style={{ background: teamById(state, nextUserMatch.aId === state.teamId ? nextUserMatch.bId : nextUserMatch.aId).color }} />
              <div className="vs-name">
                {teamName(state, nextUserMatch.aId === state.teamId ? nextUserMatch.bId : nextUserMatch.aId)}
              </div>
              <div className="vs-tag">
                forza {teamById(state, nextUserMatch.aId === state.teamId ? nextUserMatch.bId : nextUserMatch.aId).strength}
              </div>
            </div>
          </div>
          <button className="btn big" onClick={playUserMatch}>🏐 Scenda in campo!</button>
        </div>
      )}

      {state.phase !== "done" && !userAlive(state) && (
        <div className="panel next-match-card">
          <p style={{ fontSize: 16 }}>
            La tua squadra è stata eliminata 😢 Ma il campionato va avanti: guarda come finisce!
          </p>
        </div>
      )}

      {state.phase === "gironi" && (
        <div className="champ-wrap">
          <h2 className="section">Classifiche dei gironi</h2>
          <div className="groups-grid">
            {state.groups.map((g, i) => (
              <GroupTable key={i} state={state} group={g} label={["A", "B", "C", "D"][i]} />
            ))}
          </div>
        </div>
      )}

      {state.phase !== "gironi" && (
        <div className="champ-wrap">
          <h2 className="section">Tabellone</h2>
          {state.phase === "ottavi" && (
            <div className="bracket-grid">
              {["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8"].map((k, i) => (
                <MatchSlot key={k} state={state} k={k} label={`Ottavo ${i + 1}`} />
              ))}
            </div>
          )}
          {(state.phase === "quarti" || state.phase === "semifinali" || state.phase === "finale" || state.phase === "done") && (
            <>
              <div className="bracket-grid">
                {["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8"].map((k, i) => (
                  <MatchSlot key={k} state={state} k={k} label={`Ottavo ${i + 1}`} />
                ))}
              </div>
              <div className="bracket-grid">
                {["q1", "q2", "q3", "q4"].map((k, i) => (
                  <MatchSlot key={k} state={state} k={k} label={`Quarto ${i + 1}`} />
                ))}
              </div>
              <div className="bracket-grid">
                <MatchSlot state={state} k="s1" label="Semifinale 1" />
                <MatchSlot state={state} k="s2" label="Semifinale 2" />
              </div>
              <div className="bracket-grid">
                <MatchSlot state={state} k="f" label="🏆 FINALE" />
                <MatchSlot state={state} k="f3" label="Finale 3° posto" />
              </div>
            </>
          )}
        </div>
      )}
      <div style={{ height: 10 }} />
    </div>
  );
}

export type { MatchResult, TeamDef };
