"use client";
// ============ Schermata principale ============
import { useGame } from "@/store";
import { Sound } from "@/game/audio";

export default function HomeScreen() {
  const go = useGame((s) => s.go);
  const save = useGame((s) => s.save);
  const updateSave = useGame((s) => s.updateSave);

  const nav = (s: Parameters<typeof go>[0]) => {
    Sound.play("ui");
    go(s);
  };

  return (
    <div className="screen-scroll">
      <div className="home-wrap">
        <div className="logo">
          <span className="l1">VolleyDolls</span>
          <span className="l2">PALLAVOLO DELLE BAMBOLE</span>
        </div>

        <div className="home-buttons">
          <button className="btn big" onClick={() => nav("quick")}>
            🏐 Partita singola
          </button>
          <button className="btn big teal" onClick={() => nav("champ")}>
            🏆 Campionato
          </button>
          <button className="btn orange" onClick={() => nav("editor")}>
            💄 Camerino — personalizza
          </button>
          <div className="row" style={{ justifyContent: "center" }}>
            <button className="btn" onClick={() => nav("facecam")}>
              📷 La tua faccia
            </button>
            <button className="btn" onClick={() => nav("mirror")}>
              🪞 Specchio magico
            </button>
          </div>
          <div className="row" style={{ justifyContent: "center" }}>
            <button className="btn ghost" onClick={() => nav("howto")}>
              ❔ Come si gioca
            </button>
            <button className="btn ghost" onClick={() => nav("howto")}>
              📺 TV e grande schermo
            </button>
          </div>
        </div>

        <div className="record-strip">
          <span className="record-chip">
            Vittorie: <b>{save.records.wins}</b>
          </span>
          <span className="record-chip">
            Sconfitte: <b>{save.records.losses}</b>
          </span>
          <span className="record-chip">
            Titoli: <b>{save.records.titles}</b>
          </span>
          <span className="record-chip">
            In campo: <b>{save.me.name}</b>
            {save.partner ? ` e ${save.partner.name}` : ""}
          </span>
          <button
            className="record-chip"
            style={{
              cursor: "pointer",
              border: save.music ? "1px solid #45d9c5" : "1px solid rgba(255,255,255,0.15)",
              background: save.music ? "rgba(69,217,197,0.12)" : "rgba(255,255,255,0.08)",
            }}
            onClick={() => {
              updateSave({ music: !save.music });
              Sound.play("ui");
            }}
            title={save.music ? "Musica attiva — clicca per disattivare" : "Musica spenta — clicca per attivare"}
          >
            {save.music ? "🎵 Musica: on" : "🔇 Musica: off"}
          </button>
        </div>

        <p className="muted" style={{ marginTop: 10, textAlign: "center", maxWidth: 420 }}>
          Regole FIVB: set a 25 punti (tie-break a 15), best of 5, rally point, cambio campo tra i
          set. Nelle partite 1vs1 il doppio tocco è concesso.
        </p>
        <p className="muted" style={{ marginTop: 6, fontSize: 11, opacity: 0.6 }}>Versione {process.env.NEXT_PUBLIC_BUILD}</p>
      </div>
    </div>
  );
}
