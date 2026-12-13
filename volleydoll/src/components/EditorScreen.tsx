"use client";
// ============ Camerino: editor bambole ============
import { useMemo, useState } from "react";
import { useGame } from "@/store";
import DollPreview from "./DollPreview";
import type { DollConfig, HairStyle, EyeShape, BrowShape, MouthShape, JerseyPattern, SockStyle } from "@/game/types";
import { SKIN_TONES, HAIR_COLORS, EYE_COLORS, OUTFIT_COLORS } from "@/game/constants";
import { defaultDoll, defaultPartner, generateCpuDoll } from "@/game/names";
import { RNG } from "@/game/rng";
import { Sound } from "@/game/audio";

type Tab = "corpo" | "viso" | "capelli" | "outfit";

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  fmt,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  fmt?: (v: number) => string;
}) {
  return (
    <div className="ctrl-row">
      <label>
        {label} <span className="val">{fmt ? fmt(value) : Math.round(value * 100) + "%"}</span>
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

function Swatches({
  colors,
  value,
  onChange,
}: {
  colors: string[];
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div className="swatches">
      {colors.map((c) => (
        <div
          key={c}
          className={"swatch" + (value === c ? " sel" : "")}
          style={{ background: c }}
          onClick={() => {
            Sound.play("ui");
            onChange(c);
          }}
        />
      ))}
    </div>
  );
}

function Options<T extends string>({
  options,
  value,
  onChange,
  labels,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  labels?: Record<string, string>;
}) {
  return (
    <div className="opt-row">
      {options.map((o) => (
        <div
          key={o}
          className={"opt" + (value === o ? " sel" : "")}
          onClick={() => {
            Sound.play("ui");
            onChange(o);
          }}
        >
          {labels?.[o] ?? o}
        </div>
      ))}
    </div>
  );
}

export default function EditorScreen() {
  const save = useGame((s) => s.save);
  const setDoll = useGame((s) => s.setDoll);
  const go = useGame((s) => s.go);
  const editorSlot = useGame((s) => s.editorSlot);
  const setEditorSlot = useGame((s) => s.setEditorSlot);

  const initial = editorSlot === 0 ? save.me : save.partner;
  const [tab, setTab] = useState<Tab>("corpo");
  const [cfg, setCfg] = useState<DollConfig>(() => JSON.parse(JSON.stringify(initial)));

  const patch = (fn: (c: DollConfig) => void) => {
    const next = JSON.parse(JSON.stringify(cfg)) as DollConfig;
    fn(next);
    setCfg(next);
  };

  const persist = () => {
    setDoll(editorSlot, cfg);
    Sound.play("point");
  };

  const randomize = () => {
    const rng = new RNG(Math.floor(Math.random() * 1e9));
    const d = generateCpuDoll(rng, [cfg.outfit.jersey, cfg.outfit.jerseyAccent]);
    d.outfit.jersey = cfg.outfit.jersey;
    d.outfit.shorts = cfg.outfit.shorts;
    setCfg(d);
    Sound.play("ui");
  };

  const reset = () => {
    setCfg(editorSlot === 0 ? defaultDoll(cfg.name) : defaultPartner());
    Sound.play("ui");
  };

  const tabs = useMemo(
    () =>
      [
        ["corpo", "Corpo"],
        ["viso", "Viso"],
        ["capelli", "Capelli"],
        ["outfit", "Outfit"],
      ] as [Tab, string][],
    [],
  );

  return (
    <div className="screen-scroll">
      <div className="row" style={{ justifyContent: "space-between", width: "min(940px,96vw)" }}>
        <button
          className="btn ghost"
          onClick={() => {
            setDoll(editorSlot, cfg); // salvataggio automatico
            go("home");
          }}
        >
          ← Menu
        </button>
        <div className="seg" style={{ flexWrap: "wrap" }}>
          <div
            className={"opt" + (editorSlot === 0 ? " sel" : "")}
            onClick={() => {
              setDoll(editorSlot, cfg); // salva le modifiche prima di cambiare
              setEditorSlot(0);
              setCfg(JSON.parse(JSON.stringify(save.me)));
            }}
          >
            ⭐ La tua bambola
          </div>
          <div
            className={"opt" + (editorSlot === 1 ? " sel" : "")}
            onClick={() => {
              setDoll(editorSlot, cfg);
              setEditorSlot(1);
              setCfg(JSON.parse(JSON.stringify(save.partner)));
            }}
          >
            👭 La compagna
          </div>
        </div>
      </div>

      <h2 className="section">Camerino — {editorSlot === 0 ? "titolare" : "compagna di squadra"}</h2>

      <div className="editor-grid">
        <DollPreview cfg={cfg} face={editorSlot === 0 ? save.userFace ?? null : null} focus={tab === "viso" || tab === "capelli" ? "head" : "full"} />

        <div className="panel">
          <div className="tabs" style={{ padding: "14px 14px 0" }}>
            {tabs.map(([t, label]) => (
              <div key={t} className={"tab" + (tab === t ? " active" : "")} onClick={() => setTab(t)}>
                {label}
              </div>
            ))}
          </div>
          <div className="ctrl-list">
            {tab === "corpo" && (
              <>
                <div className="field">
                  <label>Nome</label>
                  <input
                    type="text"
                    value={cfg.name}
                    maxLength={14}
                    onChange={(e) => patch((c) => { c.name = e.target.value; })}
                  />
                </div>
                <Slider label="Altezza" value={cfg.body.height} min={0.85} max={1.15} step={0.01} onChange={(v) => patch((c) => { c.body.height = v; })} />
                <Slider label="Spalle" value={cfg.body.shoulders} min={0.8} max={1.3} step={0.01} onChange={(v) => patch((c) => { c.body.shoulders = v; })} />
                <Slider label="Petto" value={cfg.body.chest} min={0.85} max={1.25} step={0.01} onChange={(v) => patch((c) => { c.body.chest = v; })} />
                <Slider label="Vita" value={cfg.body.waist} min={0.75} max={1.25} step={0.01} onChange={(v) => patch((c) => { c.body.waist = v; })} />
                <Slider label="Fianchi" value={cfg.body.hips} min={0.85} max={1.3} step={0.01} onChange={(v) => patch((c) => { c.body.hips = v; })} />
                <Slider label="Lunghezza gambe" value={cfg.body.legs} min={0.85} max={1.2} step={0.01} onChange={(v) => patch((c) => { c.body.legs = v; })} />
                <Slider label="Lunghezza braccia" value={cfg.body.arms} min={0.9} max={1.15} step={0.01} onChange={(v) => patch((c) => { c.body.arms = v; })} />
                <Slider label="Dimensione testa" value={cfg.body.head} min={0.85} max={1.3} step={0.01} onChange={(v) => patch((c) => { c.body.head = v; })} />
                <div className="ctrl-row">
                  <label>Tonalità della pelle</label>
                  <Swatches colors={SKIN_TONES} value={cfg.skin} onChange={(v) => patch((c) => { c.skin = v; })} />
                </div>
              </>
            )}

            {tab === "viso" && (
              <>
                <div className="ctrl-row">
                  <label>Forma degli occhi</label>
                  <Options<EyeShape>
                    options={["tondi", "mandorla", "luminosi"]}
                    value={cfg.face.eyes}
                    onChange={(v) => patch((c) => { c.face.eyes = v; })}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Colore degli occhi</label>
                  <Swatches colors={EYE_COLORS} value={cfg.face.eyeColor} onChange={(v) => patch((c) => { c.face.eyeColor = v; })} />
                </div>
                <div className="ctrl-row">
                  <label>Sopracciglia</label>
                  <Options<BrowShape>
                    options={["sottili", "folte", "arcuate"]}
                    value={cfg.face.brows}
                    onChange={(v) => patch((c) => { c.face.brows = v; })}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Bocca</label>
                  <Options<MouthShape>
                    options={["sorriso", "seria", "risata", "bocciolo"]}
                    value={cfg.face.mouth}
                    onChange={(v) => patch((c) => { c.face.mouth = v; })}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Dettagli</label>
                  <div className="opt-row">
                    <div className={"opt" + (cfg.face.blush ? " sel" : "")} onClick={() => patch((c) => { c.face.blush = !c.face.blush; })}>
                      Rossetto/guance 😊
                    </div>
                    <div className={"opt" + (cfg.face.freckles ? " sel" : "")} onClick={() => patch((c) => { c.face.freckles = !c.face.freckles; })}>
                      Lentiggini 🌰
                    </div>
                    <div className={"opt" + (cfg.face.lashes ? " sel" : "")} onClick={() => patch((c) => { c.face.lashes = !c.face.lashes; })}>
                      Ciglia ✨
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === "capelli" && (
              <>
                <div className="ctrl-row">
                  <label>Acconciatura</label>
                  <Options<HairStyle>
                    options={["coda-alta", "doppie-code", "caschetto", "lungo", "chignon", "afro", "corto", "trecce"]}
                    value={cfg.hair.style}
                    onChange={(v) => patch((c) => { c.hair.style = v; })}
                    labels={{
                      "coda-alta": "Coda alta",
                      "doppie-code": "Doppie code",
                      caschetto: "Caschetto",
                      lungo: "Lunghi",
                      chignon: "Chignon",
                      afro: "Afro",
                      corto: "Corti",
                      trecce: "Trecce",
                    }}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Colore</label>
                  <Swatches colors={HAIR_COLORS} value={cfg.hair.color} onChange={(v) => patch((c) => { c.hair.color = v; })} />
                </div>
              </>
            )}

            {tab === "outfit" && (
              <>
                <div className="ctrl-row">
                  <label>Colore maglia</label>
                  <Swatches colors={OUTFIT_COLORS} value={cfg.outfit.jersey} onChange={(v) => patch((c) => { c.outfit.jersey = v; })} />
                </div>
                <div className="ctrl-row">
                  <label>Motivo</label>
                  <Options<JerseyPattern>
                    options={["tinta-unita", "fascia", "strisce", "cuoricini"]}
                    value={cfg.outfit.pattern}
                    onChange={(v) => patch((c) => { c.outfit.pattern = v; })}
                    labels={{
                      "tinta-unita": "Tinta unita",
                      fascia: "Fascia",
                      strisce: "Strisce",
                      cuoricini: "Cuoricini",
                    }}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Colore motivo e numero</label>
                  <Swatches colors={OUTFIT_COLORS} value={cfg.outfit.jerseyAccent} onChange={(v) => patch((c) => { c.outfit.jerseyAccent = v; })} />
                </div>
                <Slider
                  label="Numero di maglia"
                  value={cfg.outfit.number}
                  min={1}
                  max={99}
                  step={1}
                  fmt={(v) => String(Math.round(v))}
                  onChange={(v) => patch((c) => { c.outfit.number = Math.round(v); })}
                />
                <div className="ctrl-row">
                  <label>Pantaloncini</label>
                  <Swatches colors={OUTFIT_COLORS} value={cfg.outfit.shorts} onChange={(v) => patch((c) => { c.outfit.shorts = v; })} />
                </div>
                <div className="ctrl-row">
                  <label>Calzettoni</label>
                  <Options<SockStyle>
                    options={["assenti", "corti", "alti"]}
                    value={cfg.outfit.socks}
                    onChange={(v) => patch((c) => { c.outfit.socks = v; })}
                  />
                </div>
                <div className="ctrl-row">
                  <label>Colore calzettoni</label>
                  <Swatches colors={OUTFIT_COLORS} value={cfg.outfit.socksColor} onChange={(v) => patch((c) => { c.outfit.socksColor = v; })} />
                </div>
                <div className="ctrl-row">
                  <label>Scarpette</label>
                  <Swatches colors={OUTFIT_COLORS} value={cfg.outfit.shoes} onChange={(v) => patch((c) => { c.outfit.shoes = v; })} />
                </div>
                <div className="ctrl-row">
                  <label>Accessori</label>
                  <div className="opt-row">
                    <div className={"opt" + (cfg.outfit.kneePads ? " sel" : "")} onClick={() => patch((c) => { c.outfit.kneePads = !c.outfit.kneePads; })}>
                      Ginocchiere 🛡
                    </div>
                    <div className={"opt" + (cfg.outfit.headband ? " sel" : "")} onClick={() => patch((c) => { c.outfit.headband = !c.outfit.headband; })}>
                      Fascia 👒
                    </div>
                    <div className={"opt" + (cfg.outfit.wristbands ? " sel" : "")} onClick={() => patch((c) => { c.outfit.wristbands = !c.outfit.wristbands; })}>
                      Polsiere 💫
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="row">
        <button className="btn ghost" onClick={randomize}>🎲 Casuale</button>
        <button className="btn ghost" onClick={reset}>↺ Ripristina</button>
        <button className="btn big" onClick={persist}>💾 Salva bambola</button>
      </div>
      <p className="muted">Le modifiche sono salvate anche automaticamente quando esci dal camerino.</p>
      <div style={{ height: 10 }} />
    </div>
  );
}
