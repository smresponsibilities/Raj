import type { BossId, HeroId } from '../assets/manifest';
import {
  BLOOD_IMP_MAX_ALIVE,
  BLOOD_IMP_SPAWN_INTERVAL_S,
  NIDRASUR_FLUTE_AOE_S,
  NIDRASUR_SLEEP_S,
  RED_EYE_GAZE_WINDOW_S,
  SOLAR_RULE_MULTIPLIERS,
  VIZZUKAMA_GUARD_BREAK_STUN_S,
  YANTRA_LAYERS,
  YAKSHI_MATKA_TOTAL,
  applyMaaraShieldHit,
  mayurDiamondFeatherHit,
  mayurHypnoDanceStep,
  netranFlankMultiplier,
  nidrasurFluteInterrupted,
  purifyingBeamDamageScale,
  solarBeltDrainMultiplier,
  vizzukamaCounterFor,
  vizzukamaCounterMultiplier,
  yakshiMatkaComplete,
  zohakFinalePhase,
  type ChapterId,
  type MaaraShieldState,
  type VizzukamaCounter,
  type VizzukamaGuardState,
} from './ChapterRules';
import { CHAPTERS, HUB_CAST, type HubCastMember } from './ChapterData';

export interface ChapterHooks {
  toast(message: string, warn?: boolean): void;
  spawnScouts(count: number, label?: string): void;
  petrifyPlayer(seconds: number): void;
  sleepPlayer(seconds: number): void;
  spawnYantra(color: number): void;
  bossStagger(seconds: number): void;
  damageBoss(amount: number): void;
  drainEnergy(amount: number): void;
  speakHero(text: string): void;
}

export interface ChapterContext {
  heroId: HeroId;
  heroX: number;
  heroZ: number;
  heroInWater: boolean;
  heroMiniMakad: boolean;
  lighting: 'sunset' | 'day' | 'night';
  eclipse: boolean;
  bossId: BossId | null;
  bossAlive: boolean;
  bossPhase: number;
  bossX: number;
  bossZ: number;
  enemyDistance: number | null;
  enemyAngleDeg: number | null;
  solarRuleEnabled: boolean;
  matkaPositions: { x: number; z: number }[];
}

export interface ChapterRuntimeState {
  chapter: ChapterId;
  title: string;
  gazeActive: boolean;
  gazeResolved: 'none' | 'reflected' | 'petrify';
  bloodImpsSpawned: number;
  maaraShield: MaaraShieldState;
  matkasCollected: number;
  matkaTotal: number;
  clayAlive: number;
  netranFlanking: boolean;
  netranMultiplier: number;
  fluteActive: boolean;
  fluteTimer: number;
  fluteInterrupted: boolean;
  vizCounter: VizzukamaCounter;
  vizGuard: VizzukamaGuardState;
  solarMultiplier: number;
  zohakPhase: 1 | 2 | 3;
  shadowAvatarsSpawned: boolean;
  exorcised: boolean;
  yantraCount: number;
  lastHubTalk: string | null;
}

const DEFAULT_CONTEXT: ChapterContext = {
  heroId: 'raj',
  heroX: 0,
  heroZ: 0,
  heroInWater: false,
  heroMiniMakad: false,
  lighting: 'sunset',
  eclipse: false,
  bossId: null,
  bossAlive: false,
  bossPhase: 1,
  bossX: 0,
  bossZ: -7.5,
  enemyDistance: null,
  enemyAngleDeg: null,
  solarRuleEnabled: true,
  matkaPositions: [],
};

export class ChapterDirector {
  private hooks: ChapterHooks;
  chapter: ChapterId = 'chapter-1';
  private gazeTimer = 8.5;
  private gazeRemaining = 0;
  private gazeActive = false;
  private gazeResolved: 'none' | 'reflected' | 'petrify' = 'none';
  private bloodImpTimer = BLOOD_IMP_SPAWN_INTERVAL_S;
  private bloodImpsSpawned = 0;
  private maaraShield: MaaraShieldState = { shieldHp: 60, maxShieldHp: 60, broken: false, miniMakadInside: false };
  private matkasCollected = 0;
  private readonly matkaDone: boolean[] = [false, false, false];
  private clayAlive = 3;
  private netranAlerted = false;
  private netranMultiplier = 1;
  private fluteTimer = 10;
  private fluteRemaining = 0;
  private fluteActive = false;
  private fluteInterrupted = false;
  private vizCounterToastTimer = 0;
  private vizGuard: VizzukamaGuardState = { hypnoSteps: 0, featherHits: 0, guardBroken: false };
  private solarMultiplier = 1;
  private zohakPhase: 1 | 2 | 3 = 1;
  private shadowAvatarsSpawned = false;
  private exorcised = false;
  private yantraCount = 0;
  private lastHubTalk: string | null = null;
  private lastZohakPhase = 0;
  private lastCtx: Partial<ChapterContext> = {};

  constructor(hooks: ChapterHooks) {
    this.hooks = hooks;
  }

  setChapter(id: ChapterId): void {
    if (this.chapter === id) return;
    this.chapter = id;
    this.resetChapterState();
  }

  private resetChapterState(): void {
    this.gazeTimer = 8.5;
    this.gazeRemaining = 0;
    this.gazeActive = false;
    this.gazeResolved = 'none';
    this.bloodImpTimer = BLOOD_IMP_SPAWN_INTERVAL_S;
    this.bloodImpsSpawned = 0;
    this.maaraShield = { shieldHp: 60, maxShieldHp: 60, broken: false, miniMakadInside: false };
    this.matkasCollected = 0;
    this.matkaDone.fill(false);
    this.clayAlive = 3;
    this.netranAlerted = false;
    this.netranMultiplier = 1;
    this.fluteTimer = 10;
    this.fluteRemaining = 0;
    this.fluteActive = false;
    this.fluteInterrupted = false;
    this.vizGuard = { hypnoSteps: 0, featherHits: 0, guardBroken: false };
    this.vizCounterToastTimer = 0;
    this.zohakPhase = 1;
    this.shadowAvatarsSpawned = false;
    this.exorcised = false;
    this.lastZohakPhase = 0;
  }

  getState(): ChapterRuntimeState {
    return {
      chapter: this.chapter,
      title: CHAPTERS[this.chapter].title,
      gazeActive: this.gazeActive,
      gazeResolved: this.gazeResolved,
      bloodImpsSpawned: this.bloodImpsSpawned,
      maaraShield: { ...this.maaraShield },
      matkasCollected: this.matkasCollected,
      matkaTotal: YAKSHI_MATKA_TOTAL,
      clayAlive: this.clayAlive,
      netranFlanking: this.netranMultiplier > 1,
      netranMultiplier: this.netranMultiplier,
      fluteActive: this.fluteActive,
      fluteTimer: Number(this.fluteRemaining.toFixed(2)),
      fluteInterrupted: this.fluteInterrupted,
      vizCounter: vizzukamaCounterFor((this.lastCtx.heroId ?? 'raj') as HeroId),
      vizGuard: { ...this.vizGuard },
      solarMultiplier: Number(this.solarMultiplier.toFixed(2)),
      zohakPhase: this.zohakPhase,
      shadowAvatarsSpawned: this.shadowAvatarsSpawned,
      exorcised: this.exorcised,
      yantraCount: this.yantraCount,
      lastHubTalk: this.lastHubTalk,
    };
  }

  /** Scales incoming damage while Netran flank-attacks a blindspot. */
  getIncomingDamageScale(): number {
    return this.netranMultiplier;
  }

  /** Scales outgoing damage (Avasta Purifying Beam vs Zohak phase 3). */
  getOutgoingDamageScale(heroId: HeroId, slot: string): number {
    const beam = slot === 'special' || slot === 'ultimate';
    if (this.chapter === 'chapter-5' && beam && heroId === 'avasta') {
      return purifyingBeamDamageScale(heroId, this.zohakPhase);
    }
    return 1;
  }

  /** Current belt energy drain multiplier from the Solar Sunlight Rule. */
  getSolarBeltDrainMultiplier(ctx: Pick<ChapterContext, 'lighting' | 'eclipse' | 'solarRuleEnabled'>): number {
    return solarBeltDrainMultiplier(ctx.lighting, ctx.eclipse, ctx.solarRuleEnabled);
  }

  /** Called by CombatSystem/Game on every successful player cast. */
  onPlayerMoveCast(heroId: HeroId, slot: string, damage: number, ctx: Partial<ChapterContext> = {}): void {
    if (this.chapter === 'chapter-2') {
      if (heroId === 'makad_singh' && ctx.heroMiniMakad) {
        this.maaraShield = { ...this.maaraShield, miniMakadInside: true };
        this.hitMaaraShield(damage);
      }
      return;
    }
    if (this.chapter === 'chapter-3') {
      if (this.fluteActive && nidrasurFluteInterrupted(damage)) {
        this.fluteActive = false;
        this.fluteInterrupted = true;
        this.hooks.bossStagger(1.2);
        this.hooks.toast('Sleep flute interrupted! Nidrasur recoils');
        this.fluteTimer = 12;
      }
      return;
    }
    if (this.chapter === 'chapter-4' && heroId === 'mayur') {
      if (slot === 'special') {
        this.vizGuard = mayurHypnoDanceStep(this.vizGuard);
        this.hooks.toast(`Mayur HypnoDance ${this.vizGuard.hypnoSteps}/3 — Vizzukama’s guard wavers`);
      } else if (slot === 'ultimate' || slot === 'attack1') {
        this.vizGuard = mayurDiamondFeatherHit(this.vizGuard);
        if (this.vizGuard.guardBroken) {
          this.hooks.bossStagger(VIZZUKAMA_GUARD_BREAK_STUN_S);
          this.hooks.damageBoss(42);
          this.hooks.toast('Diamond feather blades shatter Vizzukama’s guard!');
        }
      }
      return;
    }
    if (this.chapter === 'chapter-5' && heroId === 'avasta' && (slot === 'special' || slot === 'ultimate')) {
      if (this.zohakPhase >= 3 && !this.exorcised) {
        this.exorcised = true;
        this.hooks.bossStagger(2.2);
        this.hooks.toast('Purifying Chakra Beam — Zohak’s smoke is exorcised!');
      }
    }
  }

  private hitMaaraShield(damage: number): void {
    const res = applyMaaraShieldHit(this.maaraShield, {
      miniMakadInside: this.maaraShield.miniMakadInside,
      frontal: true,
      damage,
    });
    this.maaraShield = res.next;
    if (res.ignored) return;
    if (this.maaraShield.broken) {
      this.hooks.toast('Maara’s shield shattered from inside by Mini Makad Singh!');
      this.hooks.spawnYantra(0xb07cff);
    }
  }

  /** Called by Game when the player parries during Asudhama’s red-eye gaze. */
  onPlayerParry(heroId: HeroId, mirrorRaised = true): boolean {
    if (this.chapter !== 'chapter-1' || !this.gazeActive) return false;
    if (heroId !== 'raj' || !mirrorRaised) return false;
    if (this.gazeRemaining > RED_EYE_GAZE_WINDOW_S) return false;
    this.gazeActive = false;
    this.gazeRemaining = 0;
    this.gazeResolved = 'reflected';
    this.hooks.bossStagger(1.8);
    this.hooks.damageBoss(36);
    this.hooks.toast('Mirror Reflect! Asudhama’s red-eye gaze turns back on him');
    this.hooks.spawnYantra(0xffe27a);
    this.gazeTimer = 10;
    return true;
  }

  /** Called by Game on every hit dealt by the player. */
  onPlayerDamageDealt(amount: number, ctx: Partial<ChapterContext> = {}): void {
    if (this.chapter === 'chapter-3' && this.fluteActive && nidrasurFluteInterrupted(amount)) {
      this.fluteActive = false;
      this.fluteInterrupted = true;
      this.hooks.bossStagger(1.2);
      this.hooks.toast('Sleep flute interrupted!');
      this.fluteTimer = 12;
    }
  }

  /** Called by Game when the hero transforms (2-layer Yantra VFX + catchphrase). */
  onTransformation(heroId: HeroId, color: number, catchphrase: string): void {
    this.yantraCount += 1;
    this.hooks.spawnYantra(color);
    this.hooks.speakHero(catchphrase);
    if (this.chapter === 'chapter-5') {
      // Solar Sunlight Rule is surfaced on every Chapter 5 transformation.
      const layers = YANTRA_LAYERS;
      this.hooks.toast(`2-Layer Yantra: ${layers.layer1.petals}-petal lotus gear + ${layers.layer2.points}-point avatar spinner`);
    }
    void heroId;
  }

  update(dt: number, ctx: ChapterContext): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.lastCtx = { ...ctx };
    this.solarMultiplier = solarBeltDrainMultiplier(ctx.lighting, ctx.eclipse, ctx.solarRuleEnabled);

    if (this.chapter === 'chapter-1' && ctx.bossId === 'asudhama' && ctx.bossAlive) {
      if (ctx.bossPhase >= 2) {
        if (!this.gazeActive) {
          this.gazeTimer -= step;
          if (this.gazeTimer <= 0) {
            this.gazeActive = true;
            this.gazeRemaining = RED_EYE_GAZE_WINDOW_S;
            this.hooks.toast('Asudhama: RED-EYE PETRIFYING GAZE — parry with Raj’s mirror!', true);
          }
        } else {
          this.gazeRemaining -= step;
          if (this.gazeRemaining <= 0) {
            this.gazeActive = false;
            this.gazeResolved = 'petrify';
            this.hooks.petrifyPlayer(1.2);
            this.hooks.toast('Petrified by the red-eye gaze — switch to Raj and reflect it!', true);
            this.gazeTimer = 10;
          }
        }
      }
      if (ctx.bossPhase >= 3) {
        this.bloodImpTimer -= step;
        if (this.bloodImpTimer <= 0 && this.bloodImpsSpawned < BLOOD_IMP_MAX_ALIVE) {
          this.bloodImpTimer = BLOOD_IMP_SPAWN_INTERVAL_S;
          this.bloodImpsSpawned += 1;
          this.hooks.spawnScouts(1, 'blood_imp');
          if (this.bloodImpsSpawned === 1) this.hooks.toast('Asudhama’s blood drops spawn Blood-Imps!', true);
        }
      }
      return;
    }

    if (this.chapter === 'chapter-2') {
      for (let i = 0; i < ctx.matkaPositions.length && i < 3; i++) {
        if (this.matkaDone[i]) continue;
        const p = ctx.matkaPositions[i];
        if (Math.hypot(ctx.heroX - p.x, ctx.heroZ - p.z) <= 1.7) {
          this.matkaDone[i] = true;
          this.matkasCollected += 1;
          this.hooks.toast(`Yakshi’s glowing clay matka ${this.matkasCollected}/${YAKSHI_MATKA_TOTAL}`);
          if (yakshiMatkaComplete(this.matkasCollected)) {
            this.hooks.toast('Yakshi’s clay matka objective complete — the spell breaks!');
            this.hooks.spawnYantra(0xff7043);
          }
        }
      }
      return;
    }

    if (this.chapter === 'chapter-3') {
      if (this.clayAlive > 0 && ctx.heroInWater && ctx.enemyDistance !== null && ctx.enemyDistance <= 3.0) {
        this.clayAlive -= 1;
        this.hooks.toast(`Ret Danav clay demon dissolves in water (${this.clayAlive}/3 left)`);
        this.hooks.spawnScouts(0);
      }
      const mult = ctx.enemyAngleDeg === null ? 1 : netranFlankMultiplier(ctx.enemyAngleDeg, ctx.heroId);
      this.netranMultiplier = mult;
      if (mult > 1 && !this.netranAlerted) {
        this.netranAlerted = true;
        this.hooks.toast(
          ctx.heroId === 'mahi'
            ? 'Netran strikes Mahi’s side blindspot! Turn to face him'
            : 'Netran flank attack! Watch your side',
          true,
        );
      } else if (mult === 1) {
        this.netranAlerted = false;
      }
      if (this.fluteActive) {
        this.fluteRemaining -= step;
        if (this.fluteRemaining <= 0) {
          this.fluteActive = false;
          this.hooks.sleepPlayer(NIDRASUR_SLEEP_S);
          this.hooks.toast('Nidrasur’s sleep flute lullaby lands — you doze off!', true);
          this.fluteTimer = 12;
        }
      } else {
        this.fluteTimer -= step;
        if (this.fluteTimer <= 0) {
          this.fluteActive = true;
          this.fluteRemaining = NIDRASUR_FLUTE_AOE_S;
          this.hooks.toast('Nidrasur: Sleep Flute AoE — hit him (18+ dmg) to interrupt!', true);
        }
      }
      return;
    }

    if (this.chapter === 'chapter-4' && ctx.bossId === 'vizukama' && ctx.bossAlive) {
      const counter = vizzukamaCounterFor(ctx.heroId);
      this.vizCounterToastTimer -= step;
      if (counter && this.vizCounterToastTimer <= 0) {
        this.vizCounterToastTimer = 8.5;
        const mult = vizzukamaCounterMultiplier(counter);
        const line =
          counter === 'red-cape-mahi'
            ? 'Vizzukama waves the red cape — Mahi’s rage is baited!'
            : counter === 'water-blast-bhasma'
              ? 'Vizzukama charges a water blast against Bhasma!'
              : counter === 'water-blast-makad'
                ? 'Vizzukama’s water blast soaks Makad Singh’s web!'
                : 'Vizzukama drains Kaka’s stamina with rain and wind!';
        this.hooks.toast(line, true);
        if (counter === 'stamina-drain-kaka') this.hooks.drainEnergy((6 * mult) / 2);
      }
      return;
    }

    if (this.chapter === 'chapter-5' && ctx.bossId === 'zohak' && ctx.bossAlive) {
      const phase = Math.max(1, Math.min(3, ctx.bossPhase)) as 1 | 2 | 3;
      this.zohakPhase = phase;
      if (phase !== this.lastZohakPhase) {
        this.lastZohakPhase = phase;
        const def = zohakFinalePhase(phase);
        if (phase === 1) {
          this.hooks.toast(`${def.title} — Jackal Guards enter the sanctum`, true);
          this.hooks.spawnScouts(2, 'jackal_guard');
        } else if (phase === 2) {
          this.hooks.toast('Zohak steals the Golden Winged Belt — Corrupted Shadow Avatars rise!', true);
          if (!this.shadowAvatarsSpawned) {
            this.shadowAvatarsSpawned = true;
            this.hooks.spawnScouts(2, 'corrupted_shadow_avatar');
          }
          this.hooks.spawnYantra(0xc62828);
        } else if (phase === 3) {
          this.hooks.toast('Ghost Skull-Smoke Zohak — Avasta’s Purifying Chakra Beam can exorcise him!', true);
        }
      }
    }
  }

  /** Nearest hub cast member dialogue line. */
  talkToHubCast(heroX: number, heroZ: number): HubCastMember | null {
    let best: HubCastMember | null = null;
    let bestDist = 6.5;
    for (const member of HUB_CAST) {
      const d = Math.hypot(heroX - member.anchor.x, heroZ - member.anchor.z);
      if (d < bestDist) {
        bestDist = d;
        best = member;
      }
    }
    if (best) {
      const line = best.dialogue[0];
      this.lastHubTalk = `${best.name}: ${line}`;
      this.hooks.toast(this.lastHubTalk);
    }
    return best;
  }

  /** Debug / codex helper: aggregate chapter state snapshot without private fields. */
  getDebugState(ctx: Partial<ChapterContext> = {}): Record<string, unknown> {
    return {
      ...this.getState(),
      vizCounter: vizzukamaCounterFor(ctx.heroId ?? 'raj'),
      solarRuleMultipliers: SOLAR_RULE_MULTIPLIERS,
      yantraLayers: YANTRA_LAYERS,
    };
  }
}
