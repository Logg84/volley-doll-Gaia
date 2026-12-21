// ============ Motore di gioco VolleyDolls ============
import * as THREE from "three";
import type { DollAction } from "./doll";
import { buildDoll, DollAnimator, applyPhotoFace, disposeDoll } from "./doll";
import { attachHeroModel, syncHeroModel } from "./heroModel";
import type { DollConfig, HudState, MatchConfig, MatchPhase } from "./types";
import { buildArena, buildLandingMarker, buildPlayerRing, buildLights, type ArenaWithBall, type LandingMarker, type PlayerRing } from "./arena";
import { COURT, PHYS, RULES } from "./constants";
import { newBallState, stepBall, solveArc, predictAtHeight, predictLandingDrag, clearsNet, type BallState, type BallEvent } from "./ball";
import { RulesEngine } from "./rules";
import { InputSystem, type ActionKey } from "./input";
import { TeamBrain, aimAwayFromDefenders, type AIHandle, type AIWorld } from "./ai";
import { Sound } from "./audio";
import { clamp, damp } from "./rng";
import { CAM_BASE, fitCamera, type CamFit } from "./camFit";

// angolo più corto da a a b, normalizzato in [-π, π)
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const dampAngle = (cur: number, target: number, lambda: number, dt: number) =>
  cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt));

type Controller = {
  isUser: boolean;
  errorRate: number;
  spikeSpeed: [number, number];
}

export class PlayerEntity implements AIHandle {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  grounded = true;
  airborne = false;
  action: DollAction = "none";
  actionTime = 0;
  actionDur = 0;
  // scivolata
  slideTimer = 0;
  slideCd = 0;
  slideRecover = 0;
  sliding = false;
  // battuta
  serving = false;
  chargeTime = -1; // <0 = non in carica
  serveParams: { target: THREE.Vector3; power: number } | null = null;
  tossTimer = -1;
  // schiacciata
  spikeArmed = false;
  pendingContact: { type: "bagher" | "palleggio"; t: number; aimX: number; aimDeep: number } | null = null;
  aiMoveVec = new THREE.Vector2();
  jumpReq = false;

  rig: ReturnType<typeof buildDoll>;
  animator = new DollAnimator();
  name: string;

  constructor(
    public cfg: DollConfig,
    public team: 0 | 1,
    public teamIdx: number,
    public idx: number,
    public isUser: boolean,
    public ctrl: Controller,
  ) {
    this.rig = buildDoll(cfg);
    void attachHeroModel(this.rig, cfg);
    this.name = cfg.name;
  }

  get busy(): boolean {
    return (
      this.action === "bagher" || this.action === "palleggio" ||
      this.action === "battuta" || this.action === "tiro-battuta" ||
      this.sliding || this.slideRecover > 0
    );
  }

  get reach() {
    return this.rig.metrics.reach;
  }
  get shoulderY() {
    return this.rig.metrics.shoulderY;
  }

  // ---- API IA ----
  setAIMove(x: number, z: number) {
    this.aiMoveVec.set(x, z);
  }

  aiTrigger(a: ActionKey) {
    EngineGlobals.trigger?.(this, a);
  }

  aiServe(target: THREE.Vector3, power: number) {
    this.serveParams = { target, power };
    EngineGlobals.trigger?.(this, "serve");
  }
}

// ponte statico per evitare dipendenze circolari AI -> Engine
const EngineGlobals: {
  trigger: ((p: PlayerEntity, a: ActionKey) => void) | null;
} = { trigger: null };

export interface EngineCallbacks {
  onHud: (s: HudState) => void;
  onMatchEnd: (r: { userWon: boolean; setsA: number; setsB: number; setScores: string[] }) => void;
}

export class GameEngine {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private arena!: ArenaWithBall;
  private marker!: LandingMarker;
  private markerInfo: {
    kind: "mine" | "opp" | "out";
    x: number;
    z: number;
    t: number;
    fromX: number;
    fromZ: number;
    ballX: number;
    ballZ: number;
  } | null = null;
  // punto in cui la palla è stata colpita l'ultima volta: da lì parte il
  // tracciato puntinato a terra (attraversa la giocatrice che ha colpito)
  private ballLaunch = new THREE.Vector3();
  private ballHasLaunch = false;
  private playerRing!: PlayerRing;
  private players: PlayerEntity[] = [];
  private ball = newBallState();
  private rules = new RulesEngine();
  input = new InputSystem();
  private brains: [TeamBrain, TeamBrain] | null = null;
  private raf = 0;
  private lastTime = 0;
  private disposed = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private hudThrottle = 0;
  private matchEnded = false;
  private lastRallyEnd: { winner: 0 | 1; reason: string; detail: string; at: number } | null = null;
  private serveHitTimer = -1;
  private serveChargeActive = false;
  private teamSide: [1 | -1, 1 | -1] = [-1, 1];
  private userEntity!: PlayerEntity;
  private config!: MatchConfig;
  private cb!: EngineCallbacks;
  private canvas!: HTMLCanvasElement;
  private aimAtPress = { x: 0, deep: 0 };
  private bannerExtra = "";
  running = false;

  attach(canvas: HTMLCanvasElement, config: MatchConfig, cb: EngineCallbacks) {
    this.canvas = canvas;
    this.config = config;
    this.cb = cb;
    EngineGlobals.trigger = (p, a) => this.handleAction(p, a);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color("#241d42");
    this.scene.fog = new THREE.Fog(0x241d42, 34, 90);
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 200);

    buildLights(this.scene);
    // il pubblico veste anche i colori delle due squadre (curve del tifo)
    this.arena = buildArena({
      home: config.userDolls[0]?.outfit.jersey ?? "#ff5ea8",
      away: config.opponentDolls[0]?.outfit.jersey ?? "#45d9c5",
    });
    this.scene.add(this.arena.group);

    // cerchietto a terra: dove atterrerà la palla in volo
    this.marker = buildLandingMarker();
    this.scene.add(this.marker.group);

    // cerchietto "sei tu" sotto la giocatrice dell'utente
    this.playerRing = buildPlayerRing();
    this.scene.add(this.playerRing.group);

    this.setupMatch();
    this.input.attach();
    window.addEventListener("resize", this.onResize);
    this.onResize();

    this.running = true;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);

    // hook di debug (solo sviluppo/test): legge lo stato interno dal browser.
    // light = versione compatta per polling ad alta frequenza dai test.
    (window as unknown as Record<string, unknown>).__vdDebug = (light?: boolean) => ({
      phase: this.rules.phase,
      score: [this.rules.score[0], this.rules.score[1]],
      sides: this.teamSide as number[],
      ball: { pos: this.ball.pos.toArray(), dead: this.ball.dead },
      touch: {
        team: this.ball.lastTouchTeam,
        player: this.ball.lastTouchPlayerIdx,
        touches: this.ball.teamTouches,
      },
      serve: { team: this.rules.serveTeam, idx: this.rules.serverIdx[this.rules.serveTeam] },
      // proiezione a schermo della palla (NDC) per i test visivi
      ballNdc: (() => {
        const v = this.ball.pos.clone().project(this.camera);
        return [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000];
      })(),
      players: this.players.map((p) => ({
        team: p.team,
        idx: p.teamIdx,
        user: p.isUser,
        pos: [Math.round(p.pos.x * 100) / 100, Math.round(p.pos.y * 100) / 100, Math.round(p.pos.z * 100) / 100],
        ...(light ? {} : {
          vel: [Math.round(p.vel.x * 100) / 100, Math.round(p.vel.y * 100) / 100, Math.round(p.vel.z * 100) / 100],
          airborne: p.airborne,
          action: p.action,
          lastTouch: this.ball.lastTouchPlayerIdx,
          // posa corrente (per verificare animazioni: ginocchia, bacino, yaw corpo)
          pose: {
            yaw: Math.round(p.rig.root.rotation.y * 100) / 100,
            lLe: Math.round(p.rig.legL.sub.rotation.x * 100) / 100,
            lRe: Math.round(p.rig.legR.sub.rotation.x * 100) / 100,
            rootY: Math.round(p.rig.visual.position.y * 1000) / 1000,
            torsoRx: Math.round(p.rig.torso.rotation.x * 100) / 100,
            aRx: Math.round(p.rig.armR.group.rotation.x * 100) / 100,
            hairX: Math.round((p.rig.hairSway[0]?.rotation.x ?? 0) * 100) / 100,
          },
        }),
      })),
      // marcatore di atterraggio (per i test: visibile, colore, punto, tempo)
      marker: this.markerInfo
        ? {
            visible: true,
            kind: this.markerInfo.kind,
            x: Math.round(this.markerInfo.x * 100) / 100,
            z: Math.round(this.markerInfo.z * 100) / 100,
            tLeft: Math.round(this.markerInfo.t * 100) / 100,
            // inizio del tracciato (il tocco) e palla ora: per verificare che
            // il percorso copra tutto il volo e parta dal personaggio
            from: [
              Math.round(this.markerInfo.fromX * 100) / 100,
              Math.round(this.markerInfo.fromZ * 100) / 100,
            ],
            ball: [
              Math.round(this.markerInfo.ballX * 100) / 100,
              Math.round(this.markerInfo.ballZ * 100) / 100,
            ],
            // proiezione a schermo del punto di atterraggio (per verifica visiva)
            ndc: (() => {
              const v = new THREE.Vector3(this.markerInfo.x, 0.05, this.markerInfo.z).project(this.camera);
              return [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000];
            })(),
            fromNdc: (() => {
              const v = new THREE.Vector3(this.markerInfo.fromX, 0.05, this.markerInfo.fromZ).project(this.camera);
              return [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000];
            })(),
            // inizio effettivo del tracciato puntinato (coda DIETRO il tocco,
            // sotto i piedi della giocatrice): per verificare che la
            // traiettoria a terra attraversa il personaggio
            trailStart: (() => {
              const t = this.marker.trailStart();
              if (!t) return null;
              const v = new THREE.Vector3(t.x, 0.05, t.z).project(this.camera);
              return {
                x: Math.round(t.x * 100) / 100,
                z: Math.round(t.z * 100) / 100,
                ndc: [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000],
              };
            })(),
          }
        : { visible: false },
      // anello "sei tu" sotto la giocatrice utente
      playerRing: this.userEntity
        ? {
            x: Math.round(this.userEntity.pos.x * 100) / 100,
            z: Math.round(this.userEntity.pos.z * 100) / 100,
          }
        : null,
      // ultimo rally concluso (per i test: motivo del punto)
      lastRallyEnd: this.lastRallyEnd
        ? {
            winner: this.lastRallyEnd.winner,
            reason: this.lastRallyEnd.reason,
            detail: this.lastRallyEnd.detail,
            atMs: Math.round(this.lastRallyEnd.at),
          }
        : null,
      ...(light ? {} : { crowd: this.arena.crowd.debugState() }),
    });
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.input.detach();
    window.removeEventListener("resize", this.onResize);
    EngineGlobals.trigger = null;
    // Evita che il hook di debug mantenga in vita il motore dopo lo smontaggio.
    delete (window as unknown as Record<string, unknown>).__vdDebug;
    for (const p of this.players) disposeDoll(p.rig);
    this.arena?.dispose();
    this.marker?.dispose();
    this.playerRing?.dispose();
    this.renderer?.dispose();
  }

  private schedule(callback: () => void, delayMs: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.disposed) callback();
    }, delayMs);
    this.timers.add(timer);
    return timer;
  }

  private onResize = () => {
    if (!this.canvas) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // verticale/orizzontale: tieni nel quadro tutta la larghezza del campo
    this.camFit = fitCamera(w / h);
    this.camera.fov = this.camFit.fov;
    this.camera.updateProjectionMatrix();
  };

  // ---------------- setup partita ----------------
  private setupMatch() {
    const cfg = this.config;
    const makeCtrl = (isUser: boolean): Controller => ({
      isUser,
      errorRate: 0,
      spikeSpeed: [12.5, 16],
    });

    // squadra A = utente
    cfg.userDolls.forEach((doll, i) => {
      const isUser = i === 0; // il primo doll è comandato dall'utente
      const ctrl = makeCtrl(isUser);
      const p = new PlayerEntity(doll, 0, i, i, isUser, ctrl);
      if (isUser) this.userEntity = p;
      this.players.push(p);
      this.scene.add(p.rig.root);
    });

    cfg.opponentDolls.forEach((doll, i) => {
      const p = new PlayerEntity(doll, 1, i, cfg.userDolls.length + i, false, makeCtrl(false));
      this.players.push(p);
      this.scene.add(p.rig.root);
    });

    // foto-volto: il viso catturato con la fotocamera sulla giocatrice utente
    if (cfg.userFace && this.userEntity) {
      applyPhotoFace(this.userEntity.rig, cfg.userFace).catch(() => {});
    }

    // IA: la compagna della squadra dell'utente è sempre di livello normale
    this.brains = [new TeamBrain(0, "normale"), new TeamBrain(1, cfg.difficulty)];

    this.rules = new RulesEngine(cfg.setsToWin, cfg.playersPerTeam);
    this.rules.teamNames = [cfg.userTeamName, cfg.opponentTeamName];
    const first = (Math.random() < 0.5 ? 0 : 1) as 0 | 1;
    this.rules.startMatch(first);
    this.teamSide = [-1, 1];
    this.ballHasLaunch = false;
    this.resetPositions();
    this.ball.dead = false;
    this.ball.lastTouchTeam = null;

    this.pushHud(true);
  }

  private resetPositions() {
    const twoPer = this.config.playersPerTeam === 2;
    for (const p of this.players) {
      const side = this.teamSide[p.team];
      const x = twoPer ? (p.teamIdx === 0 ? -2.2 : 2.2) : 0;
      p.pos.set(x, 0, side * (COURT.halfLength - 2));
      p.vel.set(0, 0, 0);
      p.rig.root.position.copy(p.pos);
      p.rig.root.rotation.y = side === -1 ? 0 : Math.PI;
      p.action = "none";
      p.sliding = false;
    }
  }

  private swapSides() {
    this.teamSide = [this.teamSide[0] * -1, this.teamSide[1] * -1] as [1 | -1, 1 | -1];
    this.ballHasLaunch = false;
    this.resetPositions();
    for (const p of this.players) {
      p.rig.root.rotation.y = this.teamSide[p.team] === -1 ? 0 : Math.PI;
    }
  }

  // ---------------- ciclo ----------------
  private loop = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.033, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // hook di test: __vdTurbo = N esegue N update per frame (il gioco in
    // headless gira a pochi fps e altrimenti non avanza in tempo reale);
    // 0 = congelato (solo render, per screenshot precisi).
    // Default 1: per il giocatore nulla cambia.
    const rawTurbo = Number((window as unknown as Record<string, unknown>).__vdTurbo);
    const turbo = Number.isFinite(rawTurbo) ? Math.max(0, Math.min(40, Math.floor(rawTurbo))) : 1;
    for (let i = 0; i < turbo; i++) this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };

  private update(dt: number) {
    const phase = this.rules.phase;

    // transizioni di fase
    this.rules.update(dt, (p) => this.onPhaseChange(p));

    // input utente -> azioni
    this.handleUserInput(dt);

    // IA
    if (this.brains) {
      const world: AIWorld = {
        ball: this.ball,
        phase: this.rules.phase,
        serveTeam: this.rules.serveTeam,
        serverIdx: this.rules.serverIdx,
        teamSide: this.teamSide,
        players: this.players,
      };
      this.brains[0].update(dt, world);
      this.brains[1].update(dt, world);
    }

    // fisica giocatori
    for (const p of this.players) this.updatePlayer(p, dt);

    // palla
    if (this.rules.phase === "serve-toss") {
      stepBall(this.ball, dt, () => {});
      this.serveHitTimer -= dt;
      if (this.serveHitTimer <= 0) this.executeServeHit();
    } else if (this.rules.phase === "rally" || this.rules.phase === "point" || this.rules.phase === "set-break") {
      stepBall(this.ball, dt, (e) => this.onBallEvent(e));
    } else if (this.rules.phase === "await-serve") {
      // palla in mano al servitore
      const server = this.currentServer();
      if (server) {
        const dir = this.attackDir(server.team);
        this.ball.pos.set(server.pos.x + dir.x * 0.3, server.shoulderY + 0.15, server.pos.z + dir.z * 0.3);
        this.ball.vel.set(0, 0, 0);
      }
    }

    // camera e rendering bambole
    this.updateCamera(dt);
    for (const p of this.players) {
      this.updateDollVisual(p, dt);
    }
    this.arena.crowd.update(dt);
    this.arena.ball.position.copy(this.ball.pos);
    this.arena.ball.rotation.x += this.ball.spinning * dt * 0.5;
    this.arena.ball.rotation.z += this.ball.spinning * dt * 0.3;

    // cerchietto di atterraggio + anello della giocatrice + animazione
    this.updateLandingMarker();
    this.marker.tick(dt);
    this.playerRing.update(this.userEntity.pos.x, this.userEntity.pos.z);
    this.playerRing.tick(dt);

    // HUD
    this.hudThrottle += dt;
    if (this.hudThrottle > 0.1) {
      this.hudThrottle = 0;
      this.pushHud(false);
    }
  }

  // ---------------- input utente ----------------
  private handleUserInput(dt: number) {
    const u = this.userEntity;
    if (!u || this.rules.phase === "match-end") return;
    const move = { ...this.input.getMove() };
    if (this.input.lateralTarget !== null) this.camAssistedMove(u, move);
    const dir = this.userWorldDir(move.x, move.z);
    u.aiMoveVec.set(dir.x, dir.z);

    // mira al momento dell'azione (per direzionare i colpi)
    const ad0 = this.attackDir(0);
    // move.x è destra-visiva: la convertito in x-mondo con lo stesso right della telecamera
    this.aimAtPress.x = move.x * -ad0.z;
    this.aimAtPress.deep = dir.dot(ad0);

    // carica battuta
    const isServer = this.rules.serveTeam === 0 && this.rules.serverIdx[0] === u.teamIdx;
    if (this.rules.phase === "await-serve" && isServer) {
      u.serving = true;
      const held =
        this.input.isHeld("schiacciata") || this.input.isHeld("serve") || this.input.isHeld("jump");
      if (held && u.chargeTime < 0) {
        u.chargeTime = 0;
        Sound.resume();
      }
      if (u.chargeTime >= 0) {
        if (held) u.chargeTime += dt;
        else this.releaseServe();
      }
    } else if (!(this.rules.phase === "await-serve" && isServer)) {
      u.serving = false;
      u.chargeTime = -1;
    }

    // azioni bordo
    for (const a of ["jump", "bagher", "palleggio", "schiacciata", "scivolata"] as ActionKey[]) {
      if (this.input.consume(a)) this.handleAction(u, a);
    }
    this.input.endFrame();
  }

  /**
   * Controllo da camera: la posizione laterale è quella chiesta dal corpo (si va lì e ci si
   * ferma, senza uscire dal campo); in profondità la giocatrice si posiziona da sola sulla
   * palla in arrivo e altrimenti torna in posizione base.
   */
  private camAssistedMove(u: PlayerEntity, move: { x: number; z: number }) {
    const ad = this.attackDir(0);
    const right = this.userWorldDir(1, 0);
    // laterale (asse destra-visiva)
    const cur = u.pos.x * right.x + u.pos.z * right.z;
    const errX = (this.input.lateralTarget as number) * COURT.halfWidth * 0.95 - cur;
    move.x = Math.abs(errX) < 0.2 ? 0 : clamp(errX * 1.8, -1, 1);
    // profondità assistita
    const side = this.teamSide[0];
    let targetZ = side * (COURT.halfLength - 2);
    if (this.rules.phase === "rally" && !this.ball.dead) {
      const land = predictLandingDrag(this.ball.pos, this.ball.vel);
      const iTouchedLast = this.ball.lastTouchTeam === 0 && this.ball.lastTouchPlayerIdx === u.teamIdx;
      if (land && Math.sign(land.point.z) === side && !iTouchedLast) {
        targetZ = side * clamp(Math.abs(land.point.z), 1.2, COURT.halfLength + 1.2);
      }
    }
    const errZ = (targetZ - u.pos.z) * ad.z; // positivo = verso la rete
    move.z = Math.abs(errZ) < 0.25 ? 0 : clamp(errZ * 1.5, -1, 1);
  }

  private userWorldDir(ix: number, iz: number) {
    // avanti = verso il campo avversario
    const ad = this.attackDir(0);
    // right = forward x up (destra SECONDO LO SCHERMO): la telecamera sta dietro la giocatrice
    // guardando verso la rete, quindi destra-visiva = cross(forward, up)
    const right = new THREE.Vector3(-ad.z, 0, ad.x);
    const out = new THREE.Vector3()
      .addScaledVector(ad, iz)
      .addScaledVector(right, ix);
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  private releaseServe() {
    const u = this.userEntity;
    if (u.chargeTime < 0) return;
    const power = clamp(u.chargeTime / 1.15, 0.15, 1);
    const ad = this.attackDir(0);
    // mira: W = lunga, S = corta, A/D = direzione (destra-visiva -> x-mondo)
    const move = this.input.getMove();
    const aimX = move.x * -ad.z;
    const deep = move.z > 0.3 ? 1 : move.z < -0.3 ? 0.25 : 0.65;
    const target = new THREE.Vector3(
      clamp(aimX, -1, 1) * 3.8,
      0,
      this.teamSide[1] * (COURT.halfLength - 0.4 - (1 - deep) * 4.6),
    );
    // errore se sovraccarico o sottocarico
    const q = power > 0.92 ? 0.55 : power > 0.55 ? 1 : 0.7;
    u.serveParams = { target, power: power * q + 0.1 };
    this.beginServeToss(u);
  }

  // ---------------- azioni ----------------
  private handleAction(p: PlayerEntity, a: ActionKey) {
    if (this.rules.phase === "match-end") return;
    const phase = this.rules.phase;

    if (a === "serve") {
      if (phase === "await-serve" && this.currentServer() === p && p.serveParams) {
        this.beginServeToss(p);
      }
      return;
    }

    if (phase !== "rally" && phase !== "serve-toss") return;

    if (a === "jump" && p.grounded && !p.sliding) {
      p.vel.y = PHYS.jumpVelocity;
      p.grounded = false;
      return;
    }

    if (a === "scivolata") {
      this.startSlide(p);
      return;
    }

    if (a === "bagher" || a === "palleggio") {
      this.tryTouchMove(p, a);
      return;
    }

    if (a === "schiacciata") {
      this.trySpike(p);
    }
  }

  private currentServer(): PlayerEntity | null {
    const team = this.rules.serveTeam;
    const idx = this.rules.serverIdx[team];
    return this.players.find((p) => p.team === team && p.teamIdx === idx) ?? null;
  }

  private attackDir(team: 0 | 1): THREE.Vector3 {
    const s = this.teamSide[team];
    return new THREE.Vector3(0, 0, -s); // dalla propria metà verso l'avversario
  }

  // ---------------- battuta ----------------
  private beginServeToss(server: PlayerEntity) {
    if (this.rules.phase !== "await-serve") return;
    server.chargeTime = -1;
    server.action = "battuta";
    server.actionTime = 0;
    server.actionDur = 0.6;
    const ad = this.attackDir(server.team);
    this.ball.pos.set(server.pos.x + ad.x * 0.3, server.shoulderY + 0.1, server.pos.z + ad.z * 0.3);
    this.ball.vel.set(0, 5.1, ad.z * 0.18);
    this.ball.dead = false;
    this.ball.lastTouchTeam = null;
    this.ball.teamTouches = 0;
    this.ball.served = false;
    this.rules.phase = "serve-toss";
    this.serveHitTimer = 0.52;
    Sound.play("whistle");
    this.pushHud(true);
  }

  private executeServeHit() {
    const server = this.currentServer();
    if (!server || this.rules.phase !== "serve-toss") return;
    const params = server.serveParams ?? { target: new THREE.Vector3(0, 0, this.teamSide[1] * 6), power: 0.6 };
    server.action = "tiro-battuta";
    server.actionTime = 0;
    server.actionDur = 0.45;

    const from = this.ball.pos.clone();
    const target = params.target.clone();
    // tempo di volo in base alla potenza: 0 = lenta e alta (2.35s), 1 = tesa (1.5s)
    // T più lunghi = palla più lenta E arco più alto: tempo di reale per posizionarsi
    const T = 2.35 - params.power * 0.85;
    let vel = solveArc(from, target, T);
    // garantisce che passi sopra la rete (se non in errore)
    const dir = this.attackDir(server.team);
    let tries = 0;
    while (!clearsNet(from, vel, dir.z as 1 | -1) && tries < 6) {
      vel = solveArc(from, target, T + 0.12 * (tries + 1));
      tries++;
    }
    this.ball.vel.copy(vel);
    this.ball.pos.copy(from);
    this.registerTouch(server, true);
    this.arena.crowd.pulse(0.16);
    Sound.play("serve");
    this.rules.enterRally();
    this.pushHud(true);
  }

  // ---------------- tocchi ----------------
  /** 2vs2: chi ha toccato per ultima la palla non può ritoccarla (vale anche per l'utente). */
  private isSecondTouch(p: PlayerEntity): boolean {
    return (
      this.config.playersPerTeam === 2 &&
      this.ball.lastTouchTeam === p.team &&
      this.ball.lastTouchPlayerIdx === p.idx
    );
  }

  private tryTouchMove(p: PlayerEntity, type: "bagher" | "palleggio") {
    if (p.busy) return;
    if (this.rules.phase === "rally" && this.isSecondTouch(p)) {
      // doppio tocco impossibile: gesto a vuoto, la palla resta alla compagna
      p.action = type;
      p.actionTime = 0;
      p.actionDur = 0.25;
      return;
    }
    const minH = type === "bagher" ? 0.06 : 1.45;
    const maxH = type === "bagher" ? 1.62 : 3.6;
    const idealH = (minH + maxH) / 2;

    // cerca il momento migliore di contatto nei prossimi 0.35s
    const simPos = this.ball.pos.clone();
    const simVel = this.ball.vel.clone();
    let bestT = -1;
    let bestDist = Infinity;
    for (let t = 0; t <= 0.35; t += 0.05) {
      const h = simPos.y + simVel.y * t - 0.5 * PHYS.gravity * t * t;
      if (h < minH - 0.15 || h > maxH + 0.35) continue;
      const px = simPos.x + simVel.x * t;
      const pz = simPos.z + simVel.z * t;
      const d = Math.hypot(px - p.pos.x, pz - p.pos.z);
      const cost = d + Math.abs(h - idealH) * 0.4;
      if (cost < bestDist) {
        bestDist = cost;
        bestT = t;
      }
    }
    const reachR = type === "bagher" ? 1.3 : 1.15;
    if (bestT < 0 || bestDist > reachR + 0.5) {
      // troppo lontana: piccola animazione a vuoto
      p.action = type;
      p.actionTime = 0;
      p.actionDur = 0.25;
      return;
    }
    const aim = p.isUser ? { ...this.aimAtPress } : { x: 0, deep: 0 };
    p.pendingContact = { type, t: bestT, aimX: aim.x, aimDeep: aim.deep };
    p.action = type;
    p.actionTime = 0;
    p.actionDur = Math.max(0.3, bestT + 0.2);
  }

  private executeTouch(p: PlayerEntity, type: "bagher" | "palleggio", aimX: number, aimDeep: number) {
    const contact = this.ball.pos.clone();
    const dist = Math.hypot(contact.x - p.pos.x, contact.z - p.pos.z);
    let q = clamp(1 - Math.max(0, dist - 0.25) / 1.3, 0.25, 1);
    if (!p.isUser) {
      const err = this.brainError(p);
      if (Math.random() < err) q *= 0.3 + Math.random() * 0.3;
      else q = Math.min(1, q + 0.25);
    }

    const side = this.teamSide[p.team];
    const oppSide = this.teamSide[1 - p.team] as 1 | -1;
    const mates = this.players.filter((m) => m.team === p.team && m !== p);
    const teammate = mates[0];
    const touchesBefore = this.ball.lastTouchTeam === p.team ? this.ball.teamTouches : 0;

    let target: THREE.Vector3;
    let T: number;
    let overNet = false;

    const mustSendOver = touchesBefore >= 2; // questo è il 3° tocco: obbligatorio andare oltre
    const wantOver = aimDeep > 0.5; // l'utente spinge in avanti: vuole mandarla oltre

    if (type === "palleggio" && !mustSendOver && !wantOver) {
      // alzata per la schiacciata (per la compagna o per se stessa in 1vs1)
      if (teammate) {
        target = new THREE.Vector3(
          clamp(teammate.pos.x + teammate.vel.x * 0.35, -3.6, 3.6),
          2.75,
          side * 1.15,
        );
      } else {
        target = new THREE.Vector3(clamp(p.pos.x, -3.4, 3.4), 2.7, side * 1.35);
      }
      T = 1.8 + (1 - q) * 0.3;
    } else if (!mustSendOver && !wantOver) {
      // passaggio in bagher verso la zona d'alzata
      target = new THREE.Vector3(
        clamp(contact.x * 0.25, -2, 2),
        1.15,
        side * 2.1,
      );
      T = 1.7 + (1 - q) * 0.35;
    } else {
      // palla oltre la rete
      overNet = true;
      const baseZ = oppSide * (4.5 + (aimDeep > 0 ? 2.6 : 0));
      target = new THREE.Vector3(
        clamp(aimX * 4.1 + (Math.random() - 0.5) * 0.8, -4.2, 4.2),
        0.05,
        baseZ + (Math.random() - 0.5) * 1.4,
      );
      if (!p.isUser && Math.random() < this.brainError(p)) {
        target.z = oppSide * 10.2; // lunga!
      }
      T = type === "palleggio" ? 2.3 : 2.05;
    }

    // rumore di errore
    const ang = (1 - q) * 0.55;
    const nx = target.x + (Math.random() - 0.5) * 2 * ang * 3;
    target.x = clamp(nx, -6.5, 6.5);
    const vel = solveArc(contact, target, T);
    if (overNet) {
      let tries = 0;
      while (!clearsNet(contact, vel, -side as 1 | -1) && tries < 5) {
        const v2 = solveArc(contact, target, T + 0.12 * (tries + 1));
        vel.copy(v2);
        tries++;
      }
    }
    this.ball.pos.copy(contact);
    this.ball.vel.copy(vel);
    this.registerTouch(p, false);
    this.arena.crowd.pulse(0.1);
    Sound.play(type === "bagher" ? "bump" : "set");
  }

  private trySpike(p: PlayerEntity) {
    if (p.sliding || p.slideRecover > 0) return;
    if (!p.grounded) {
      // già in aria: colpisci se la palla è raggiungibile
      this.trySpikeSwing(p);
      return;
    }
    // salto verso il punto d'intercettazione
    const spikeH = Math.min(p.reach - 0.22, 3.1);
    const at = predictAtHeight(this.ball.pos, this.ball.vel, spikeH);
    if (!at || at.t > 0.85) {
      p.action = "schiacciata";
      p.actionTime = 0;
      p.actionDur = 0.3; // animazione a vuoto
      return;
    }
    const dx = at.point.x - p.pos.x;
    const dz = at.point.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3.4) {
      p.action = "schiacciata";
      p.actionTime = 0;
      p.actionDur = 0.3;
      return;
    }
    // salta con spinta orizzontale verso la palla
    const jumpT = 2 * PHYS.jumpVelocity / PHYS.gravity;
    // la schiacciata sostituisce un eventuale tocco già programmato
    // (utente: J poi L → vale solo il salto, niente doppio contatto)
    p.pendingContact = null;
    const lead = Math.min(1, at.t / Math.max(0.05, jumpT * 0.75));
    const tx = at.point.x - dx * (1 - lead) * 0.4;
    const tz = at.point.z - dz * (1 - lead) * 0.4;
    p.vel.y = PHYS.jumpVelocity;
    p.grounded = false;
    if (dist > 0.4) {
      p.vel.x = ((tx - p.pos.x) / Math.max(0.35, jumpT * 0.5)) * 0.55;
      p.vel.z = ((tz - p.pos.z) / Math.max(0.35, jumpT * 0.5)) * 0.55;
      const sp = Math.hypot(p.vel.x, p.vel.z);
      const maxS = this.maxSpeed(p) * 1.05;
      if (sp > maxS) {
        p.vel.x *= maxS / sp;
        p.vel.z *= maxS / sp;
      }
    }
    p.action = "schiacciata";
    p.actionTime = 0;
    p.actionDur = 1.2;
    p.spikeArmed = true;
  }

  private trySpikeSwing(p: PlayerEntity) {
    // in 2vs2 nessuna (utente compreso) sceglie un secondo tocco di fila: se è lei
    // l'ultima toccatrice, lo swing si ritira (il doppio tocco è fallo)
    if (this.isSecondTouch(p)) {
      p.spikeArmed = false;
      return;
    }
    const hand = new THREE.Vector3(p.pos.x, Math.min(p.reach, p.pos.y + p.reach - 0.05), p.pos.z);
    const d = hand.distanceTo(this.ball.pos);
    if (d > 1.05 || this.ball.pos.y < 1.35) {
      return;
    }
    p.spikeArmed = false;
    p.action = "schiacciata-aria";
    p.actionTime = 0;
    p.actionDur = 0.4;

    const oppSide = this.teamSide[1 - p.team] as 1 | -1;
    let target: THREE.Vector3;
    let T: number;
    let pallonetto = false;

    if (p.isUser) {
      const aim = { ...this.aimAtPress };
      if (aim.deep < 0) {
        // pallonetto: corto e morbido
        pallonetto = true;
        target = new THREE.Vector3(clamp(aim.x * 2.6, -3.6, 3.6), 0.05, oppSide * 2.3);
        T = 1.85;
      } else {
        const x = aim.x !== 0 ? aim.x * 3.8 : -Math.sign(p.pos.x || 1) * 2.6;
        const zDeep = aim.deep > 0 ? 8.1 : 6.4;
        target = new THREE.Vector3(x, 0.05, oppSide * zDeep);
        T = 0.95;
      }
    } else {
      const foes = this.players.filter((f) => f.team !== p.team).map((f) => f.pos);
      target = aimAwayFromDefenders(oppSide, foes, Math.random);
      if (Math.random() < this.brainError(p) * 0.7) {
        if (Math.random() < 0.5) target.z = oppSide * 10.5;
        else target.z = oppSide * 3.0; // in rete
      }
      const [smin, smax] = this.brainSpikeSpeed(p);
      const speed = smin + Math.random() * (smax - smin);
      const dist = target.distanceTo(this.ball.pos);
      T = clamp(dist / speed, 0.85, 1.45);
    }

    const contact = this.ball.pos.clone();
    let vel = solveArc(contact, target, T);
    if (!pallonetto) {
      let tries = 0;
      while (!clearsNet(contact, vel, oppSide) && tries < 6) {
        vel = solveArc(contact, target, T + 0.1 * (tries + 1));
        tries++;
      }
    }
    this.ball.pos.copy(contact);
    this.ball.vel.copy(vel);
    this.registerTouch(p, false);
    this.arena.crowd.pulse(0.24);
    Sound.play("spike");
  }

  private startSlide(p: PlayerEntity) {
    if (!p.grounded || p.slideCd > 0 || p.sliding || p.slideRecover > 0) return;
    let dir = new THREE.Vector3(p.aiMoveVec.x, 0, p.aiMoveVec.y);
    if (dir.lengthSq() < 0.05) {
      dir = this.attackDir(p.team);
    }
    dir.normalize();
    p.sliding = true;
    p.slideTimer = PHYS.slideDuration;
    p.slideCd = PHYS.slideCooldown;
    p.action = "scivolata";
    p.actionTime = 0;
    p.actionDur = PHYS.slideDuration;
    p.vel.x = dir.x * (PHYS.slideImpulse + Math.abs(p.vel.x) * 0.3);
    p.vel.z = dir.z * (PHYS.slideImpulse + Math.abs(p.vel.z) * 0.3);
    Sound.play("slide");
  }

  // ---------------- regole e tocchi ----------------
  private registerTouch(p: PlayerEntity, isServe: boolean) {
    // il tocco chiude OGNI altro contatto già programmato della stessa
    // giocatrice: senza questo, palleggio programmato + schiacciata in volo
    // (spikeArmed) possono scattare a un frame di distanza → doppio tocco
    // hook di test: registro dei tocchi (squadra, giocatrice, n° tocco, servizio)
    const tlog = (window as unknown as Record<string, unknown>).__vdTouchLog as unknown[] | undefined;
    tlog?.push({ team: p.team, idx: p.idx, user: p.isUser, serve: isServe, prevTeam: this.ball.lastTouchTeam, prevIdx: this.ball.lastTouchPlayerIdx, phase: this.rules.phase });
    p.spikeArmed = false;
    p.pendingContact = null;
    // il tracciato a terra parte da qui: sotto il personaggio che colpisce
    this.ballLaunch.copy(this.ball.pos);
    this.ballHasLaunch = true;
    const team = p.team;
    const prevTeam = this.ball.lastTouchTeam;
    const prevPlayer = this.ball.lastTouchPlayerIdx;
    if (prevTeam === team) {
      this.ball.teamTouches += 1;
    } else {
      this.ball.teamTouches = 1;
    }
    this.ball.lastTouchTeam = team;
    this.ball.lastTouchPlayerIdx = p.idx;
    this.ball.dead = false;

    if (isServe) {
      this.ball.teamTouches = 1;
      return;
    }

    // falli
    if (this.ball.teamTouches > RULES.maxTeamTouches) {
      this.endRally((1 - team) as 0 | 1, "Quattro tocchi!", `Troppi tocchi per ${this.rules.teamNames[team]}`);
      return;
    }
    // doppio tocco: stesso giocatore due volte di fila (solo 2vs2)
    if (
      prevTeam === team &&
      prevPlayer === p.idx &&
      this.config.playersPerTeam === 2
    ) {
      this.endRally((1 - team) as 0 | 1, "Doppio tocco!", `${p.name} ha toccato due volte di fila`);
    }
  }

  private onBallEvent(e: BallEvent) {
    if (this.rules.phase !== "rally") {
      if (e.type === "floor") Sound.play("bounce");
      return;
    }
    if (e.type === "net") {
      Sound.play("net");
      // la deviazione sulla rete inizia un nuovo tratto di traiettoria
      this.ballLaunch.copy(this.ball.pos);
      return;
    }
    if (e.type === "crossed" && e.outsideAntenna) {
      const lastTeam = this.ball.lastTouchTeam ?? 0;
      this.endRally((1 - lastTeam) as 0 | 1, "Fuori antenna!", "La palla è passata fuori dalle antenne");
      return;
    }
    if (e.type === "floor") {
      Sound.play("bounce");
      const landingSide = e.side; // metà campo dove è caduta
      const defTeam = this.teamSide[0] === landingSide ? 0 : 1;
      const lastTeam = this.ball.lastTouchTeam ?? 1 - defTeam;
      if (e.insideCourt) {
        const winner = (1 - defTeam) as 0 | 1;
        if (lastTeam === defTeam) {
          this.endRally(winner, `Punto ${this.rules.teamNames[winner]}!`, "La palla è caduta nel loro campo");
        } else {
          this.endRally(winner, `Che punto di ${this.rules.teamNames[winner]}!`, "La palla è atterrata nel campo avversario");
        }
      } else {
        const winner = (1 - lastTeam) as 0 | 1;
        if (!this.ball.served && lastTeam === this.rules.serveTeam) {
          this.endRally(winner, "Battuta sbagliata!", "Il servizio non è entrato nel campo");
        } else {
          this.endRally(winner, "Fuori!", `${this.rules.teamNames[lastTeam]} ha mandato la palla fuori`);
        }
      }
    }
  }

  private endRally(winner: 0 | 1, reason: string, detail: string) {
    if (this.rules.phase !== "rally") return;
    // esposto nel hook di debug per i test (chi ha vinto e perché)
    this.lastRallyEnd = { winner, reason, detail, at: performance.now() };
    const r = this.rules.rallyPoint({ winner, reason, detail });
    this.rules.enterPointPhase();
    this.ball.dead = true;
    Sound.play(winner === 0 ? "cheer" : "point");
    this.arena.crowd.cheer(); // ola negli spalti

    // animazioni
    for (const p of this.players) {
      p.action = p.team === winner ? "celebrate" : "delusa";
      p.actionTime = 0;
      p.actionDur = 2.2;
    }

    if (r.matchEnded) {
      this.rules.enterMatchEnd();
      this.matchEnded = true;
      Sound.play(this.rules.winner === 0 ? "matchwin" : "setwin");
      this.pushHud(true);
      this.schedule(() => {
        this.cb.onMatchEnd({
          userWon: this.rules.winner === 0,
          setsA: this.rules.sets[0],
          setsB: this.rules.sets[1],
          setScores: this.rules.setScores,
        });
      }, 2400);
      return;
    }
    if (r.courtSwapNow) {
      this.bannerExtra = "Cambio campo!";
      this.rules.noteTieBreakSwapDone();
      this.schedule(() => this.swapSides(), 900);
    }
    this.pushHud(true);
  }

  private onPhaseChange(p: MatchPhase) {
    if (p === "await-serve") {
      this.bannerExtra = "";
      // palla al servitore
      this.ball.dead = false;
      this.ball.lastTouchTeam = null;
      this.ball.teamTouches = 0;
      this.ball.served = false;
      this.ball.vel.set(0, 0, 0);
      // a ogni punto tutte le giocatrici tornano alle posizioni di partenza
      this.resetPositions();
      this.input.recenterTick++;
      for (const pl of this.players) {
        pl.action = "none";
        pl.pendingContact = null;
        pl.spikeArmed = false;
      }
      this.pushHud(true);
    }
  }

  // ---------------- aggiornamento giocatori ----------------
  private maxSpeed(p: PlayerEntity) {
    if (p.isUser) return PHYS.playerMaxSpeed;
    return this.brains ? this.brains[p.team].moveSpeed : 5.4;
  }

  private brainError(p: PlayerEntity) {
    if (p.isUser) return 0;
    return this.brains ? this.brains[p.team].errorRate : 0.12;
  }

  private brainSpikeSpeed(p: PlayerEntity): [number, number] {
    if (p.isUser) return [8.5, 11];
    return this.brains ? this.brains[p.team].spikeSpeedRange : [7.5, 10];
  }

  private updatePlayer(p: PlayerEntity, dt: number) {
    // timers azioni
    if (p.action !== "none") {
      p.actionTime += dt;
      if (p.actionTime >= p.actionDur && p.action !== "celebrate" && p.action !== "delusa") {
        if (p.action !== "scivolata" || !p.sliding) p.action = "none";
      }
      if ((p.action === "celebrate" || p.action === "delusa") && p.actionTime > 2.0) {
        if (this.rules.phase === "await-serve" || this.rules.phase === "rally") p.action = "none";
      }
    }

    // contatto programmato (bagher/palleggio)
    if (p.pendingContact) {
      p.pendingContact.t -= dt;
      if (p.pendingContact.t <= 0) {
        const pc = p.pendingContact;
        p.pendingContact = null;
        const d = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
        const maxR = pc.type === "bagher" ? 1.35 : 1.2;
        if (d < maxR && this.rules.phase === "rally" && !this.isSecondTouch(p)) {
          this.executeTouch(p, pc.type, pc.aimX, pc.aimDeep);
        }
      }
    }

    // schiacciata in volo: colpisci appena raggiungibile
    if (p.spikeArmed && !p.grounded && this.rules.phase === "rally") {
      this.trySpikeSwing(p);
    }
    if (p.grounded) p.spikeArmed = false;

    // scivolata: recupero palla bassa
    if (p.sliding) {
      p.slideTimer -= dt;
      const d = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
      if (
        this.rules.phase === "rally" &&
        d < 1.6 &&
        this.ball.pos.y < 1.25 &&
        this.ball.lastTouchTeam !== p.team
      ) {
        // difesa disperata!
        const side = this.teamSide[p.team];
        const target = new THREE.Vector3(clamp(p.pos.x * 0.3, -3, 3), 0.6, side * 3.8);
        this.ball.vel.copy(solveArc(this.ball.pos.clone(), target, 1.75));
        this.registerTouch(p, false);
        Sound.play("bump");
        this.bannerExtra = "Che difesa!";
      }
      if (p.slideTimer <= 0) {
        p.sliding = false;
        p.slideRecover = PHYS.slideRecover;
        if (p.action === "scivolata") p.action = "none";
      }
    } else if (p.slideRecover > 0) {
      p.slideRecover -= dt;
    }
    if (p.slideCd > 0) p.slideCd -= dt;

    // movimento
    let desiredX = 0;
    let desiredZ = 0;
    const canMove = !(p.sliding || p.slideRecover > 0);
    if (canMove) {
      const mv = p.aiMoveVec;
      const sp = this.maxSpeed(p);
      desiredX = mv.x * sp;
      desiredZ = mv.y * sp;
    }
    const accel = p.sliding ? 0 : PHYS.playerAccel;
    const dvx = desiredX - p.vel.x;
    const dvz = desiredZ - p.vel.z;
    p.vel.x += clamp(dvx, -accel * dt, accel * dt);
    p.vel.z += clamp(dvz, -accel * dt, accel * dt);
    if (Math.abs(desiredX) < 0.01 && Math.abs(p.vel.x) < 0.05) p.vel.x = 0;
    if (Math.abs(desiredZ) < 0.01 && Math.abs(p.vel.z) < 0.05) p.vel.z = 0;

    // gravità
    if (!p.grounded) {
      p.vel.y -= PHYS.gravity * dt;
    }

    // integrazione
    p.pos.addScaledVector(p.vel, dt);

    // terreno
    if (p.pos.y <= 0) {
      p.pos.y = 0;
      if (!p.grounded) p.grounded = true;
      p.vel.y = 0;
    }
    p.airborne = !p.grounded;

    // limiti campo + zona libera
    const limX = COURT.halfWidth + 4.5;
    const limZ = COURT.halfLength + 3.5;
    p.pos.x = clamp(p.pos.x, -limX, limX);
    p.pos.z = clamp(p.pos.z, -limZ, limZ);

    // la rete è invalicabile: la giocatrice resta sempre nella propria metà.
    // Invariante: p.pos.z * pSide ≥ netGap (es. metà z<0 → z ≤ -0.4)
    const pSide = this.teamSide[p.team];
    const netGap = 0.4; // margine corpo-rete: il torso non compenetra la rete
    if (p.pos.z * pSide < netGap) {
      p.pos.z = pSide * netGap;
      if (p.vel.z * pSide < 0) p.vel.z = 0; // annulla la spinta contro la rete
    }

    // il servitore deve restare dietro la propria linea di fondo
    const isServer = this.rules.serveTeam === p.team && this.rules.serverIdx[p.team] === p.teamIdx;
    if (this.rules.phase === "await-serve" && isServer) {
      const side = this.teamSide[p.team];
      if (side === -1) p.pos.z = clamp(p.pos.z, -limZ, -COURT.halfLength - 0.05);
      else p.pos.z = clamp(p.pos.z, COURT.halfLength + 0.05, limZ);
    }
  }

  private updateDollVisual(p: PlayerEntity, dt: number) {
    p.rig.root.position.copy(p.pos);
    const side = this.teamSide[p.team];
    const netYaw = side === -1 ? 0 : Math.PI;

    // guarda la palla (yaw mondo, poi riportato nel frame del corpo)
    const toBall = new THREE.Vector3().subVectors(this.ball.pos, p.pos);
    const pitch = clamp((this.ball.pos.y - 1.5) / 6, -0.6, 0.6);

    const speed = Math.hypot(p.vel.x, p.vel.z);
    const spNorm = speed / PHYS.playerMaxSpeed;

    // orientamento: default verso la rete; se scatta forte lateralmente o
    // all'indietro, il corpo ruota verso la direzione di corsa (corsa vera) —
    // la testa continua comunque a seguire la palla
    let yawT = netYaw;
    const free = p.action === "none" || p.action === "scivolata";
    if (p.grounded && free && spNorm > 0.45) {
      // componenti locali della velocità nel frame verso-rete
      const fz = Math.sin(netYaw);
      const fc = Math.cos(netYaw);
      const localZ = (p.vel.x * fz + p.vel.z * fc) / PHYS.playerMaxSpeed;
      const localX = (p.vel.x * fc - p.vel.z * fz) / PHYS.playerMaxSpeed;
      const turnNeed = clamp(-localZ * 0.85 + Math.abs(localX) * 0.75, 0, 1);
      const w = clamp((spNorm - 0.45) / 0.3, 0, 1) * turnNeed;
      if (w > 0.01) {
        const moveYaw = Math.atan2(p.vel.x, p.vel.z);
        const off = clamp(wrapAngle(moveYaw - netYaw), -2.35, 2.35);
        yawT = netYaw + off * w;
      }
    }
    p.rig.root.rotation.y = dampAngle(p.rig.root.rotation.y, yawT, 9, dt);

    // vettore movimento locale rispetto all'orientamento attuale del corpo
    const yaw = p.rig.root.rotation.y;
    const fx = Math.sin(yaw);
    const fc2 = Math.cos(yaw);
    const moveZ = clamp((p.vel.x * fx + p.vel.z * fc2) / PHYS.playerMaxSpeed, -1.3, 1.3);
    const moveX = clamp((p.vel.x * fc2 - p.vel.z * fx) / PHYS.playerMaxSpeed, -1.2, 1.2);

    // testa: direzione mondo della palla riportata nel frame (eventualmente ruotato) del corpo
    const ballYaw = Math.atan2(toBall.x, toBall.z);
    const lookYaw = clamp(wrapAngle(ballYaw - yaw) * 0.55, -1.2, 1.2);

    p.animator.update(p.rig, dt, {
      moveSpeed: clamp(spNorm, 0, 1.3),
      moveX,
      moveZ,
      velY: p.vel.y,
      airborne: p.airborne,
      action: p.action,
      actionTime: p.actionTime,
      actionDur: p.actionDur,
      lookYaw,
      lookPitch: pitch,
    });
    syncHeroModel(p.rig);
  }

  // ---------------- marcatore di atterraggio ----------------
  // Fin dove cadrà la palla in volo: anello a terra sul punto esatto
  // (con attrito, come la fisica reale) + percorso puntinato che copre TUTTO
  // il volo: parte dal punto del tocco — sotto la giocatrice che ha colpito —
  // attraversa il campo (e i personaggi in mezzo) e finisce nel cerchietto.
  // I puntini già sorvolati si spengono. Colori: ambra = nostro campo,
  // ciano = campo avversario, rosa = fuori.
  private updateLandingMarker() {
    const inFlight =
      this.rules.phase === "rally" &&
      !this.ball.dead &&
      this.ball.pos.y > 0.3 &&
      this.ball.vel.lengthSq() > 0.4;
    if (!inFlight) {
      this.markerInfo = null;
      this.marker.hide();
      return;
    }
    const land = predictLandingDrag(this.ball.pos, this.ball.vel);
    if (!land || Math.abs(land.point.x) > 14 || Math.abs(land.point.z) > 16) {
      this.markerInfo = null;
      this.marker.hide();
      return;
    }
    const out =
      Math.abs(land.point.x) > COURT.halfWidth + 0.05 ||
      Math.abs(land.point.z) > COURT.halfLength + 0.05;
    const onUserHalf = land.point.z * this.teamSide[0] > 0;
    const kind: "mine" | "opp" | "out" = out ? "out" : onUserHalf ? "mine" : "opp";
    // da dove parte il tracciato: dall'ultimo tocco (o dalla palla se il
    // volo è iniziato senza un tocco registrato, es. a inizio partita)
    const fromX = this.ballHasLaunch ? this.ballLaunch.x : this.ball.pos.x;
    const fromZ = this.ballHasLaunch ? this.ballLaunch.z : this.ball.pos.z;
    this.markerInfo = {
      kind,
      x: land.point.x,
      z: land.point.z,
      t: land.t,
      fromX,
      fromZ,
      ballX: this.ball.pos.x,
      ballZ: this.ball.pos.z,
    };
    this.marker.show(
      land.point.x,
      land.point.z,
      land.t,
      fromX,
      fromZ,
      this.ball.pos.x,
      this.ball.pos.z,
      kind,
    );
  }

  // ---------------- camera ----------------
  private camPos = new THREE.Vector3(0, 4, -14);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camFit: CamFit = { fov: CAM_BASE.fov, dolly: 0, lift: 0 };

  private updateCamera(dt: number) {
    const u = this.userEntity;
    const side = this.teamSide[0]; // -1 = utente nella metà z<0
    // visuale TV: la camera è ancorata alla LINEA DI FONDO della squadra utente,
    // non alla giocatrice → inquadra il campo intero, rete al centro, spazio sopra per l'arco
    const targetPos = new THREE.Vector3(
      THREE.MathUtils.clamp(u.pos.x * 0.55, -3, 3),
      Math.max(CAM_BASE.height, u.pos.y + 6.2) + this.camFit.lift,
      side * (COURT.halfLength + CAM_BASE.backOffset + this.camFit.dolly),
    );
    // punto guardato: un filo sopra il nastro della rete, centro campo —
    // lascia aria sopra la rete per leggere l'arco della palla
    const lookTarget = new THREE.Vector3(
      this.ball.pos.x * 0.45,
      1.0,
      THREE.MathUtils.clamp(this.ball.pos.z * 0.28, -3.0, 3.0),
    );
    this.camPos.lerp(targetPos, 1 - Math.exp(-2.6 * dt));
    this.camLook.lerp(lookTarget, 1 - Math.exp(-3.0 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // ---------------- HUD ----------------
  private pushHud(force: boolean) {
    void force;
    const u = this.userEntity;
    const touchesLeft =
      this.ball.lastTouchTeam !== null ? RULES.maxTeamTouches - this.ball.teamTouches : RULES.maxTeamTouches;
    const hud = this.rules.hudState({
      touchesLeft: Math.max(0, touchesLeft),
      powerMeter: u && u.chargeTime >= 0 ? clamp(u.chargeTime / 1.15, 0, 1) : 0,
      serveAiming: this.rules.phase === "await-serve" && this.rules.serveTeam === 0 && u.serving,
    });
    if (this.bannerExtra && this.rules.phase === "rally") {
      hud.banner = this.bannerExtra;
    }
    this.cb.onHud(hud);
  }

  // pausa quando la UI lo richiede (menu, fine partita)
  setPaused(v: boolean) {
    if (v && this.running) {
      this.running = false;
      cancelAnimationFrame(this.raf);
    } else if (!v && !this.running && !this.matchEnded) {
      this.running = true;
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  // ---------------- debug / test (non usato dalla UI) ----------------
  debugForcePoint(winner: 0 | 1) {
    if (this.rules.phase === "rally" || this.rules.phase === "await-serve") {
      this.endRally(winner, "Punto (debug)", "test");
    }
  }

  debugFinishMatch(userWon: boolean) {
    if (this.matchEnded) return;
    const scores = userWon
      ? ["25-18", "22-25", "25-20", "25-15"]
      : ["20-25", "25-22", "18-25", "21-25"];
    this.rules.sets = userWon ? [3, 1] : [1, 3];
    this.rules.setScores = scores;
    this.rules.enterMatchEnd();
    this.matchEnded = true;
    this.running = true;
    for (const p of this.players) {
      p.action = p.team === (userWon ? 0 : 1) ? "celebrate" : "delusa";
      p.actionTime = 0;
      p.actionDur = 2.2;
    }
    Sound.play(userWon ? "matchwin" : "setwin");
    this.pushHud(true);
    this.schedule(() => {
      this.cb.onMatchEnd({
        userWon,
        setsA: userWon ? 3 : 1,
        setsB: userWon ? 1 : 3,
        setScores: scores,
      });
    }, 800);
  }
}
