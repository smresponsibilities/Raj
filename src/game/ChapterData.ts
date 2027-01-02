import type { BossId, HeroId } from '../assets/manifest';
import { CHAPTER_IDS, type ChapterId } from './ChapterRules';

/**
 * R14-4: five-film canon chapter data, living hub cast and the 14 ranked
 * villains codex. Every entry traces to docs/references/FILM_FRAME_ATLAS.json
 * and the film-data branches (docs/films/film-1 … film-5).
 */

export interface ChapterDefinition {
  id: ChapterId;
  film: 1 | 2 | 3 | 4 | 5;
  filmTitle: string;
  title: string;
  subtitle: string;
  bossId: BossId | null;
  unlockHero: HeroId;
  arenas: readonly string[];
  landmarks: readonly string[];
  mechanics: readonly string[];
  catchphrases: readonly string[];
  quest: string;
}

export const CHAPTERS: Readonly<Record<ChapterId, ChapterDefinition>> = {
  'chapter-1': {
    id: 'chapter-1',
    film: 1,
    filmTitle: 'Raj aur Asudhama Ki Ladai',
    title: 'Chapter 1 · Pali Nagar & Asudhama’s Cave',
    subtitle: 'The Red-Eye Petrifying Gaze and the mirror reflection',
    bossId: 'asudhama',
    unlockHero: 'makad_singh',
    arenas: ['Pali Nagar Mela', 'Pali Nagar village & shrine hut', 'Asudhama’s mountain cave shrine'],
    landmarks: ['Animated Ferris wheel', 'Mela tents & lantern arcade', 'Asudhama cave shrine arch'],
    mechanics: [
      'Red-Eye Petrifying Gaze defeated by timed Raj Mirror Reflect / Parry',
      'Phase 3 blood-red drops spawn Blood-Imps around Asudhama',
      'Mirror reflection petrifies Asudhama to stone',
    ],
    catchphrases: ['Yantra ki shakti!', 'Raj, Mystical Belt!'],
    quest: 'Break Asudhama’s red-eye gaze and reflect it with the mirror.',
  },
  'chapter-2': {
    id: 'chapter-2',
    film: 2,
    filmTitle: 'Raj Ki Nayi Chunatiyaan',
    title: 'Chapter 2 · Desert Oasis, Backwaters & Karna Kavach Temple',
    subtitle: 'Maara’s shield, Yakshi’s glowing clay matkas and the 7-jump Kavach Temple',
    bossId: 'kaalicharan',
    unlockHero: 'naga',
    arenas: ['Desert Oasis', 'Kerala Backwaters', 'Karna’s Kavach Temple'],
    landmarks: ['7-jump Kavach Temple platforms', 'Desert oasis palms', 'Backwater boat & glowing clay matkas'],
    mechanics: [
      'Maara’s shield mini-encounter countered by Mini Makad Singh sneaking inside',
      'Yakshi’s glowing clay matka objective (3 matkas)',
      'Playable 7-jump Kavach Temple climb',
    ],
    catchphrases: ['Yantra ki shakti!', 'Kavach ki raksha!'],
    quest: 'Sneak Mini Makad Singh inside Maara’s shield and collect Yakshi’s 3 glowing matkas.',
  },
  'chapter-3': {
    id: 'chapter-3',
    film: 3,
    filmTitle: 'Attack of the Demons',
    title: 'Chapter 3 · Aflatoon’s Arcade Trial & Nightmare Realm',
    subtitle: 'Ret Danav clay trio, Netran’s flank ambush and Nidrasur’s sleep flute',
    bossId: null,
    unlockHero: 'mayur',
    arenas: ['Divine Belt video-game arena', 'Nightmare Realm', 'Demon Fortress'],
    landmarks: ['Aflatoon arcade portal', 'Ret Danav clay trio', 'Nightmare Realm spires & sleep vortex'],
    mechanics: [
      'Ret Danav clay trio dissolves when knocked or lured into water',
      'Netran flank-attacks exploit Mahi’s side blindspot',
      'Nidrasur’s sleep-flute AoE can be interrupted with a heavy hit',
    ],
    catchphrases: ['Divine Belt, game on!', 'Aflatoon ka challenge!'],
    quest: 'Lure the clay trio into water and interrupt Nidrasur’s sleep flute.',
  },
  'chapter-4': {
    id: 'chapter-4',
    film: 4,
    filmTitle: 'Vizzukama Ki Takkar',
    title: 'Chapter 4 · Vizzukama’s Fortress',
    subtitle: 'Adaptive counters until Mayur’s HypnoDance shatters the guard',
    bossId: 'vizukama',
    unlockHero: 'avasta',
    arenas: ['Mystic Forest & Mossy Canyon', 'Vizzukama Fortress', 'Vizzukama’s lake & island'],
    landmarks: ['Vizzukama fortress gateway', 'Fortress lake pillar', 'Red-cape bait banner'],
    mechanics: [
      'Red cape bait vs Mahi',
      'Water blast vs Bhasma / Makad Singh',
      'Stamina drain vs Kaka',
      'Mayur’s 3-step HypnoDance + 3 diamond feather blades shatter Vizzukama’s guard',
    ],
    catchphrases: ['Mayur, HypnoDance!', 'Peacock feather storm!'],
    quest: 'Survive Vizzukama’s adaptive counters and break his guard as Mayur.',
  },
  'chapter-5': {
    id: 'chapter-5',
    film: 5,
    filmTitle: 'Return of Zohak',
    title: 'Chapter 5 · Nimti Fort & Crystal Astral Sanctum',
    subtitle: 'Golden Winged Belt, corrupted shadow avatars and the Purifying Chakra Beam',
    bossId: 'zohak',
    unlockHero: 'avasta',
    arenas: ['Nimti Fort exterior & throne hall', 'Crystal Astral Sanctum', 'Nimti pyramid temple'],
    landmarks: ['Nimti Fort gate & throne', 'Crystal Astral Sanctum monoliths', 'Chakra Staff pedestal'],
    mechanics: [
      '2-Layer Yantra Transformation VFX (lotus gear ring + pentagon avatar spinner + crimson lightning + red-gold wipe)',
      'Toggleable Solar Sunlight Rule: faster belt drain at Night / Eclipse',
      'Zohak 3-phase finale: Nimti General + Jackal Guards → steals Golden Winged Belt & summons Corrupted Red-Eyed Shadow Avatars → Ghost Skull-Smoke exorcised by Avasta’s Purifying Chakra Beam',
    ],
    catchphrases: ['Yantra ki shakti!', 'Avasta, Chakra Beam!'],
    quest: 'Reclaim the Golden Winged Belt and exorcise Zohak with Avasta’s Purifying Chakra Beam.',
  },
};

export function chapterForMission(missionIndex: number): ChapterId {
  if (missionIndex <= 0) return 'chapter-1';
  if (missionIndex === 1) return 'chapter-2';
  if (missionIndex === 2) return 'chapter-4';
  return 'chapter-5';
}

export function chapterForFilm(film: number): ChapterId {
  const found = CHAPTER_IDS.find((id) => CHAPTERS[id].film === film);
  return found ?? 'chapter-1';
}

export interface HubCastMember {
  id: 'meera' | 'bala' | 'roshan' | 'rishi_satya_vachan' | 'bakra';
  name: string;
  role: string;
  outfit: string;
  palette: readonly string[];
  anchor: { x: number; z: number };
  dialogue: readonly string[];
  codex: string;
}

export const HUB_CAST: readonly HubCastMember[] = [
  {
    id: 'meera',
    name: 'Meera',
    role: 'Raj’s closest friend and mirror-bearer',
    outfit: 'Pink kurta with yellow dotted hem, red leggings and ponytail',
    palette: ['#f06292', '#ffd54f', '#e53935'],
    anchor: { x: -4.2, z: 8.2 },
    dialogue: [
      'Raj, yeh mirror le lo — Asudhama ki nazar isi se lautegi!',
      'The mirror reflects the red-eye gaze back onto Asudhama.',
    ],
    codex: 'Film 1: raises the hand mirror at 60:14 so Asudhama’s petrifying gaze turns back on him. Film 5: holds the plaques with Bala in the Crystal Astral Sanctum.',
  },
  {
    id: 'bala',
    name: 'Bala',
    role: 'Tech genius with the Divine Belt laptop',
    outfit: 'Lime shirt, cap, glasses and laptop',
    palette: ['#9ccc65', '#37474f', '#90a4ae'],
    anchor: { x: 4.2, z: 8.2 },
    dialogue: [
      'Laptop ready — Divine Belt game map aur Nimti temple hologram load ho gaye!',
      'My laptop traced Aflatoon’s game arena and the Nimti temple layout.',
    ],
    codex: 'Film 3 & 5: Bala’s laptop boots the cursed Divine Belt game and later projects the Nimti temple hologram.',
  },
  {
    id: 'roshan',
    name: 'Roshan',
    role: 'Raj’s father and expedition guide',
    outfit: 'Yellow shirt, blue cap and grey moustache',
    palette: ['#fbc02d', '#1976d2', '#9e9e9e'],
    anchor: { x: -7.2, z: 6.0 },
    dialogue: [
      'Beta, Pali Nagar mela aur Nimti fort dono ke raaste yaad rakho.',
      'Stay close to the team — the fortress guards patrol the bridge.',
    ],
    codex: 'Film 1, 3 & 5: guides the family through Pali Nagar and the Nimti jungle expedition.',
  },
  {
    id: 'rishi_satya_vachan',
    name: 'Rishi Satya Vachan',
    role: 'Sage of the Mystical Belt',
    outfit: 'White and saffron robes with rudraksha beads',
    palette: ['#fff3e0', '#ff8f00', '#5d4037'],
    anchor: { x: 7.2, z: 6.0 },
    dialogue: [
      'Surya ke prakaash mein hi belt ki shakti tikti hai — raat aur grahan mein dhyaan rakho.',
      'The Solar Sunlight Rule: the belt drains faster under night and eclipse.',
    ],
    codex: 'Film 1 & 4: reveals the belt’s origin and the sun-temple bearing. Film 5: warns of the eclipse.',
  },
  {
    id: 'bakra',
    name: 'Bakra',
    role: 'Cursed half-goat prince of Nimti',
    outfit: 'Half-goat humanoid with curved horns, goatee and royal sash',
    palette: ['#8d6e63', '#d7ccc8', '#c62828'],
    anchor: { x: 0, z: 10.4 },
    dialogue: [
      'Main Bakra hoon — Nimti ka shraapit aadha-bakre rajkumar. Zohak ne mera rajya chheena!',
      'Zohak’s shadow army marches from the pyramid when the sun dies.',
    ],
    codex: 'Film 5: cursed half-goat prince introduced at 13:12; guides the team to Nimti Fort and the Crystal Astral Sanctum.',
  },
];

export interface RankedVillain {
  rank: number;
  name: string;
  film: number;
  arena: string;
  weakness: string;
  counter: string;
  codex: string;
}

export const RANKED_VILLAINS: readonly RankedVillain[] = [
  { rank: 1, name: 'Zohak', film: 5, arena: 'Nimti Fort / Crystal Astral Sanctum', weakness: 'Purifying Chakra Beam (Avasta)', counter: 'Exorcise Ghost Skull-Smoke Zohak in phase 3 as Avasta', codex: 'Nimti general who steals the Golden Winged Belt and becomes a red-eyed smoke skull.' },
  { rank: 2, name: 'Vizzukama', film: 4, arena: 'Vizzukama Fortress', weakness: 'Mayur’s HypnoDance + diamond feathers', counter: 'Break his adaptive guard with 3 HypnoDance steps and 3 diamond feather hits', codex: 'Twin-arm serpent shapeshifter who tailors counters to each avatar.' },
  { rank: 3, name: 'Asudhama', film: 1, arena: 'Asudhama’s mountain cave shrine', weakness: 'Mirror-reflected red-eye gaze', counter: 'Timed Raj Mirror Reflect / Parry during the petrifying beam', codex: 'Crimson ravager whose red-eye gaze petrifies victims to stone and spawns Blood-Imps from spilled blood.' },
  { rank: 4, name: 'Kaalicharan', film: 2, arena: 'Karna Kavach Temple', weakness: 'Light / Avasta', counter: 'Break the deathless crown with radiant light', codex: 'Lich lord of Kali Yuga and keeper of the deathless crown.' },
  { rank: 5, name: 'Aflatoon', film: 3, arena: 'Divine Belt arcade arena', weakness: 'Arena hazards turned back', counter: 'Clear the arcade trial and interrupt his game traps', codex: 'Jester sorcerer who traps the kids inside the cursed Divine Belt game.' },
  { rank: 6, name: 'Nidrasur', film: 3, arena: 'Nightmare Realm', weakness: 'Heavy hit interrupt (>=18 damage)', counter: 'Interrupt his sleep-flute AoE before the lullaby resolves', codex: 'Nightmare demon whose magic flute puts the whole party to sleep.' },
  { rank: 7, name: 'Ret Danav Trio (Andu, Pandu, Mandu)', film: 3, arena: 'Nightmare Realm / Demon Fortress', weakness: 'Water / heavy knockback', counter: 'Knock or lure the clay demons into water so they dissolve', codex: 'Three grey-tan clay goblin demons that dissolve when doused.' },
  { rank: 8, name: 'Netran', film: 3, arena: 'Divine Belt colosseum', weakness: 'Side awareness', counter: 'Watch Mahi’s side blindspot and turn to face Netran’s flank strike', codex: 'Flank assassin who exploits the blindspot beside Mahi.' },
  { rank: 9, name: 'Maara', film: 2, arena: 'Desert Oasis', weakness: 'Mini Makad Singh inside shield', counter: 'Sneak Mini Makad Singh inside the shield and strike from within', codex: 'Desert sorcerer shielded by a barrier that stops frontal attacks.' },
  { rank: 10, name: 'Yakshi', film: 2, arena: 'Kerala Backwaters', weakness: 'Glowing clay matka objective', counter: 'Collect all 3 glowing clay matkas to break her spell', codex: 'Spirit bound to glowing clay pots along the backwaters.' },
  { rank: 11, name: 'Dr. Jung', film: 1, arena: 'Dead forest', weakness: 'Naga’s serpent coils', counter: 'Break his beast serum in the forest clearing', codex: 'Scientist experimenting with green serum in the dead forest.' },
  { rank: 12, name: 'Gypsy Sorceress', film: 3, arena: 'Demon Fortress dungeon', weakness: 'Interrupt her staff ritual', counter: 'Strike while she channels the green sleep vortex', codex: 'Hooded sorceress who opens the Nightmare Realm and wields ink shadow claws.' },
  { rank: 13, name: 'Jackal Guard Captain', film: 5, arena: 'Nimti Fort', weakness: 'Fire / heavy finishers', counter: 'Break the cyan-crystal spear phalanx in phase 1', codex: 'Nimti palace guard captain with gold headdress, white kilt and cyan crystal staff.' },
  { rank: 14, name: 'Corrupted Red-Eyed Shadow Avatars', film: 5, arena: 'Crystal Astral Sanctum', weakness: 'Avasta’s Purifying Chakra Beam', counter: 'Purify each shadow avatar before Zohak’s exorcism', codex: 'Blackened copies of Mahi, Kaka, Mayur and Naga with glowing red eyes.' },
];

export function getChapterCodex(id: ChapterId): { chapter: ChapterDefinition; cast: readonly HubCastMember[]; villains: readonly RankedVillain[] } {
  return { chapter: CHAPTERS[id], cast: HUB_CAST, villains: RANKED_VILLAINS };
}
