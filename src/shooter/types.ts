export interface Vec {
  x: number;
  y: number;
}

export type EnemyKind = 'chaser' | 'shooter' | 'tank' | 'speeder' | 'boss';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pos: Vec;
  vel: Vec;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  color: string;
  score: number;
  shootTimer: number;
  flash: number;
  // boss-only
  phaseTimer?: number;
  attackPattern?: number;
  wobble?: number;
}

export interface Bullet {
  id: number;
  pos: Vec;
  vel: Vec;
  radius: number;
  damage: number;
  fromPlayer: boolean;
  color: string;
  life: number;
  pierceUsed?: number;
  trail: Vec[];
}

export type PowerKind = 'heal' | 'rapid' | 'nuke' | 'shield';

export interface PowerUp {
  id: number;
  kind: PowerKind;
  pos: Vec;
  life: number;
  bob: number;
}

export interface Particle {
  pos: Vec;
  vel: Vec;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  glow?: boolean;
}

export interface CoinDrop {
  id: number;
  pos: Vec;
  vel: Vec;
  value: number;
  bob: number;
}

export interface FloatingText {
  id: number;
  pos: Vec;
  text: string;
  color: string;
  life: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  apply: (p: PlayerStats) => void;
}

export interface PlayerStats {
  maxHp: number;
  speed: number;
  fireRate: number;
  damage: number;
  bulletSpeed: number;
  multishot: number;
  spread: number;
  pierce: number;
  regen: number;
  magnet: number;
  crit: number;
}

export const BASE_STATS: PlayerStats = {
  maxHp: 100,
  speed: 230,
  fireRate: 4.5,
  damage: 12,
  bulletSpeed: 520,
  multishot: 1,
  spread: 0.16,
  pierce: 0,
  regen: 0,
  magnet: 50,
  crit: 0.05,
};

export const UPGRADES: UpgradeDef[] = [
  { id: 'dmg', name: 'Hollow Points', desc: '+25% damage', icon: '💥', apply: (p) => { p.damage *= 1.25; } },
  { id: 'rof', name: 'Trigger Mod', desc: '+25% fire rate', icon: '⚡', apply: (p) => { p.fireRate *= 1.25; } },
  { id: 'speed', name: 'Combat Boots', desc: '+15% move speed', icon: '👟', apply: (p) => { p.speed *= 1.15; } },
  { id: 'hp', name: 'Body Armor', desc: '+30 max HP, heal 30', icon: '🛡️', apply: (p) => { p.maxHp += 30; } },
  { id: 'multi', name: 'Split Barrel', desc: '+1 bullet per shot', icon: '🔱', apply: (p) => { p.multishot += 1; p.spread += 0.05; } },
  { id: 'pierce', name: 'AP Rounds', desc: 'Bullets pierce +1 enemy', icon: '🎯', apply: (p) => { p.pierce += 1; } },
  { id: 'crit', name: 'Weak Spot Scan', desc: '+10% crit chance', icon: '👁️', apply: (p) => { p.crit = Math.min(0.8, p.crit + 0.1); } },
  { id: 'regen', name: 'Nano Meds', desc: 'Regenerate 2 HP/sec', icon: '💚', apply: (p) => { p.regen += 2; } },
  { id: 'magnet', name: 'Loot Magnet', desc: '+60% coin pickup range', icon: '🧲', apply: (p) => { p.magnet *= 1.6; } },
  { id: 'bspeed', name: 'Accelerator', desc: '+20% bullet speed', icon: '🚀', apply: (p) => { p.bulletSpeed *= 1.2; } },
];

export const ENEMY_DEFS: Record<Exclude<EnemyKind, 'boss'>, { hp: number; speed: number; radius: number; damage: number; color: string; score: number }> = {
  chaser: { hp: 30, speed: 90, radius: 16, damage: 10, color: '#ef4444', score: 10 },
  speeder: { hp: 18, speed: 180, radius: 12, damage: 8, color: '#f59e0b', score: 15 },
  shooter: { hp: 40, speed: 65, radius: 17, damage: 12, color: '#a855f7', score: 25 },
  tank: { hp: 140, speed: 48, radius: 26, damage: 20, color: '#22c55e', score: 50 },
};

export const BOSS_DEFS = [
  { name: 'THE CRUSHER', color: '#f43f5e', hp: 1400, radius: 52, speed: 55, damage: 30, score: 1000 },
  { name: 'VOID SPINNER', color: '#8b5cf6', hp: 2200, radius: 46, speed: 70, damage: 30, score: 1500 },
  { name: 'GOLD TYRANT', color: '#f59e0b', hp: 3400, radius: 58, speed: 62, damage: 35, score: 2200 },
];

export const ARENA_W = 1280;
export const ARENA_H = 720;

export function isBossWave(wave: number): boolean {
  return wave % 5 === 0;
}

export function bossForWave(wave: number) {
  return BOSS_DEFS[Math.min(BOSS_DEFS.length - 1, Math.floor(wave / 5) - 1)];
}
