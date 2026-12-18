import {
  ARENA_H,
  ARENA_W,
  BASE_STATS,
  BOSS_DEFS,
  ENEMY_DEFS,
  UPGRADES,
  bossForWave,
  isBossWave,
  type Bullet,
  type CoinDrop,
  type Enemy,
  type EnemyKind,
  type FloatingText,
  type Particle,
  type PlayerStats,
  type PowerKind,
  type PowerUp,
} from './types';
import { sfx } from './sound';

export interface InputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  firing: boolean;
}

export interface Player {
  pos: Vec2;
  hp: number;
  fireCooldown: number;
  invuln: number;
  facing: number;
  dashCooldown: number;
  dashActive: number;
  dashDx: number;
  dashDy: number;
}

type Vec2 = { x: number; y: number };

export interface GameState {
  phase: 'playing' | 'gameover' | 'upgrade';
  wave: number;
  score: number;
  coins: number;
  kills: number;
  combo: number; // kills within combo window
  comboTimer: number;
  comboScore: number; // bonus points accumulated from combo
  player: Player;
  stats: PlayerStats;
  enemies: Enemy[];
  bullets: Bullet[];
  particles: Particle[];
  coinsDrops: CoinDrop[];
  powerUps: PowerUp[];
  texts: FloatingText[];
  pendingUpgrades: string[];
  nextId: number;
  spawnQueue: EnemyKind[];
  spawnTimer: number;
  time: number;
  shake: number;
  flashWhite: number;
  bossName: string | null;
  // temporary power states
  rapidTimer: number;
  shieldTimer: number;
  bombs: number;
  bossWarning: number;
  bestCombo: number;
}

export function newGame(): GameState {
  return {
    phase: 'playing',
    wave: 1,
    score: 0,
    coins: 0,
    kills: 0,
    combo: 0,
    comboTimer: 0,
    comboScore: 0,
    player: { pos: { x: ARENA_W / 2, y: ARENA_H / 2 }, hp: BASE_STATS.maxHp, fireCooldown: 0, invuln: 0, facing: -Math.PI / 2, dashCooldown: 0, dashActive: 0, dashDx: 0, dashDy: 0 },
    stats: { ...BASE_STATS },
    enemies: [],
    bullets: [],
    particles: [],
    coinsDrops: [],
    powerUps: [],
    texts: [],
    pendingUpgrades: [],
    nextId: 1,
    spawnQueue: [],
    spawnTimer: 0.5,
    time: 0,
    shake: 0,
    flashWhite: 0,
    bossName: null,
    rapidTimer: 0,
    shieldTimer: 0,
    bombs: 2,
    bossWarning: 0,
    bestCombo: 0,
  };
}

export function startWave(s: GameState, wave: number) {
  s.wave = wave;
  s.bossName = null;
  if (isBossWave(wave)) {
    s.bossWarning = 2.2;
    s.bossName = bossForWave(wave).name;
    s.spawnQueue = ['boss'];
  } else {
    s.spawnQueue = buildSpawnList(wave);
  }
  s.spawnTimer = 0.6;
}

function buildSpawnList(wave: number): EnemyKind[] {
  const list: EnemyKind[] = [];
  const push = (kind: EnemyKind, count: number) => {
    for (let i = 0; i < count; i++) list.push(kind);
  };
  push('chaser', 4 + Math.floor(wave * 1.6));
  if (wave >= 3) push('speeder', Math.floor((wave - 1) * 1.2));
  if (wave >= 5) push('shooter', Math.floor((wave - 3) * 0.9));
  if (wave >= 7) push('tank', Math.floor((wave - 5) * 0.5));
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function edgeSpawn(s: GameState): Vec2 {
  let pos = { x: 0, y: 0 };
  for (let tries = 0; tries < 8; tries++) {
    const edge = Math.floor(Math.random() * 4);
    pos =
      edge === 0 ? { x: Math.random() * ARENA_W, y: -40 }
      : edge === 1 ? { x: ARENA_W + 40, y: Math.random() * ARENA_H }
      : edge === 2 ? { x: Math.random() * ARENA_W, y: ARENA_H + 40 }
      : { x: -40, y: Math.random() * ARENA_H };
    const dx = pos.x - s.player.pos.x;
    const dy = pos.y - s.player.pos.y;
    if (dx * dx + dy * dy > 320 * 320) break;
  }
  return pos;
}

function spawnEnemy(s: GameState, kind: Exclude<EnemyKind, 'boss'>, wave: number): Enemy {
  const hpScale = 1 + (wave - 1) * 0.22;
  const def = ENEMY_DEFS[kind];
  return {
    id: s.nextId++,
    kind,
    pos: edgeSpawn(s),
    vel: { x: 0, y: 0 },
    hp: def.hp * hpScale,
    maxHp: def.hp * hpScale,
    speed: def.speed * (1 + (wave - 1) * 0.015),
    radius: def.radius,
    damage: def.damage,
    color: def.color,
    score: def.score,
    shootTimer: 1.2 + Math.random() * 2,
    flash: 0,
  };
}

function spawnBoss(s: GameState, wave: number): Enemy {
  const def = bossForWave(wave);
  const tier = Math.floor(wave / 5);
  const hp = def.hp * (1 + (tier - 1) * 0.4);
  sfx.bossWarn();
  return {
    id: s.nextId++,
    kind: 'boss',
    pos: { x: ARENA_W / 2, y: -80 },
    vel: { x: 0, y: 0 },
    hp,
    maxHp: hp,
    speed: def.speed,
    radius: def.radius,
    damage: def.damage,
    color: def.color,
    score: def.score,
    shootTimer: 2,
    phaseTimer: 0,
    attackPattern: 0,
    wobble: 0,
    flash: 0,
  };
}

function burst(s: GameState, pos: Vec2, color: string, n: number, speed = 170, glow = false) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.7);
    s.particles.push({
      pos: { x: pos.x, y: pos.y },
      vel: { x: Math.cos(a) * v, y: Math.sin(a) * v },
      life: 0.4 + Math.random() * 0.35,
      maxLife: 0.75,
      color,
      size: 2 + Math.random() * 3,
      glow,
    });
  }
}

function addText(s: GameState, pos: Vec2, text: string, color: string) {
  s.texts.push({ id: s.nextId++, pos: { x: pos.x, y: pos.y - 20 }, text, color, life: 0.9 });
}

function fire(s: GameState) {
  const p = s.player;
  const st = s.stats;
  const rateBoost = s.rapidTimer > 0 ? 2 : 1;
  const n = st.multishot;
  for (let i = 0; i < n; i++) {
    const offset = n === 1 ? 0 : (i - (n - 1) / 2) * st.spread;
    const angle = p.facing + offset + (Math.random() - 0.5) * 0.03;
    const crit = Math.random() < st.crit;
    s.bullets.push({
      id: s.nextId++,
      pos: { x: p.pos.x + Math.cos(angle) * 18, y: p.pos.y + Math.sin(angle) * 18 },
      vel: { x: Math.cos(angle) * st.bulletSpeed, y: Math.sin(angle) * st.bulletSpeed },
      radius: crit ? 5.5 : 4,
      damage: st.damage * (crit ? 2.5 : 1),
      fromPlayer: true,
      color: crit ? '#fbbf24' : '#67e8f9',
      life: 1.6,
      trail: [],
    });
  }
  p.fireCooldown = 1 / (st.fireRate * rateBoost);
  if (st.multishot >= 4 || s.rapidTimer > 0) sfx.shootBig();
  else sfx.shoot();
}

function dropCoins(s: GameState, pos: Vec2, count: number) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 60 + Math.random() * 120;
    s.coinsDrops.push({
      id: s.nextId++,
      pos: { x: pos.x, y: pos.y },
      vel: { x: Math.cos(a) * v, y: Math.sin(a) * v },
      value: 1,
      bob: Math.random() * Math.PI * 2,
    });
  }
}

function maybeDropPower(s: GameState, pos: Vec2, chance: number) {
  if (Math.random() > chance) return;
  const kinds: PowerKind[] = ['heal', 'rapid', 'nuke', 'shield'];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  s.powerUps.push({ id: s.nextId++, kind, pos: { x: pos.x, y: pos.y }, life: 12, bob: 0 });
}

function killEnemy(s: GameState, e: Enemy) {
  s.kills++;
  s.combo++;
  s.comboTimer = 2.5;
  s.bestCombo = Math.max(s.bestCombo, s.combo);

  // combo multiplier: each kill beyond the first adds +10% up to x3
  const mult = Math.min(3, 1 + (s.combo - 1) * 0.1);
  const gained = Math.round(e.score * mult);
  s.score += gained;
  if (s.combo >= 3) addText(s, e.pos, `+${gained} x${mult.toFixed(1)}`, '#fbbf24');

  const isBoss = e.kind === 'boss';
  burst(s, e.pos, e.color, isBoss ? 60 : 14, isBoss ? 320 : 170, true);
  if (isBoss) {
    sfx.bigKill();
    s.shake = 20;
    s.flashWhite = 0.4;
    dropCoins(s, e.pos, 30);
    maybeDropPower(s, e.pos, 1); // guaranteed
    addText(s, e.pos, 'BOSS DOWN!', '#fbbf24');
  } else {
    sfx.kill();
    dropCoins(s, e.pos, e.kind === 'tank' ? 5 : e.kind === 'shooter' ? 3 : 2);
    maybeDropPower(s, e.pos, 0.05);
  }
}

function damageEnemy(s: GameState, e: Enemy, dmg: number) {
  e.hp -= dmg;
  e.flash = 0.08;
  if (e.hp <= 0) killEnemy(s, e);
}

function hurtPlayer(s: GameState, dmg: number) {
  const p = s.player;
  if (p.invuln > 0 || s.shieldTimer > 0) {
    if (s.shieldTimer > 0 && p.invuln <= 0) {
      s.shieldTimer = 0; // shield absorbs one hit
      p.invuln = 0.8;
      burst(s, p.pos, '#38bdf8', 20, 220, true);
      sfx.pickup();
    }
    return;
  }
  p.hp -= dmg;
  p.invuln = 0.7;
  s.shake = Math.min(16, s.shake + 9);
  s.combo = 0; // getting hit breaks your combo
  burst(s, p.pos, '#f87171', 12, 210);
  sfx.hurt();
  if (p.hp <= 0) {
    p.hp = 0;
    s.phase = 'gameover';
    sfx.gameover();
  }
}

export function tryDash(s: GameState, input: InputState) {
  const p = s.player;
  if (p.dashCooldown > 0 || p.dashActive > 0) return;
  const mx = input.moveX;
  const my = input.moveY;
  const len = Math.hypot(mx, my);
  if (len < 0.2) return;
  p.dashActive = 0.16;
  p.dashDx = mx / len;
  p.dashDy = my / len;
  p.dashCooldown = 2;
  p.invuln = Math.max(p.invuln, 0.3);
  sfx.dash();
  burst(s, p.pos, '#22d3ee', 14, 200, true);
}

export function detonateBomb(s: GameState) {
  if (s.bombs <= 0 || s.phase !== 'playing') return;
  s.bombs--;
  s.flashWhite = 0.5;
  s.shake = 18;
  sfx.bomb();
  // nuke: heavy damage + clear enemy bullets
  for (const e of s.enemies) {
    if (e.kind === 'boss') damageEnemy(s, e, 300);
    else damageEnemy(s, e, 9999);
  }
  s.bullets = s.bullets.filter((b) => b.fromPlayer);
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  burst(s, s.player.pos, '#ffffff', 50, 400, true);
}

function bossStep(s: GameState, e: Enemy, dt: number) {
  const p = s.player;
  e.wobble = (e.wobble ?? 0) + dt;
  e.phaseTimer = (e.phaseTimer ?? 0) - dt;

  const dx = p.pos.x - e.pos.x;
  const dy = p.pos.y - e.pos.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  // drifts toward player slowly, bobs
  e.pos.x += nx * e.speed * dt + Math.cos(e.wobble * 1.4) * 40 * dt;
  e.pos.y += ny * e.speed * dt + Math.sin(e.wobble * 1.1) * 40 * dt;

  if ((e.phaseTimer ?? 0) <= 0) {
    e.attackPattern = Math.floor(Math.random() * 3);
    e.phaseTimer = 2.4;
    e.shootTimer = 0.15; // fire immediately on pattern start
  }

  e.shootTimer -= dt;
  if (e.shootTimer <= 0) {
    const pattern = e.attackPattern ?? 0;
    const tier = Math.floor(s.wave / 5);
    if (pattern === 0) {
      // radial burst
      const count = 10 + tier * 2;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + e.wobble;
        s.bullets.push(mkEnemyBullet(e, a, 200));
      }
      sfx.enemyShoot();
      e.shootTimer = 1.4;
    } else if (pattern === 1) {
      // aimed shotgun
      const base = Math.atan2(ny, nx);
      for (let i = -3; i <= 3; i++) {
        s.bullets.push(mkEnemyBullet(e, base + i * 0.16, 280));
      }
      sfx.enemyShoot();
      e.shootTimer = 1.1;
    } else {
      // spiral
      const a = e.wobble * 4;
      for (let i = 0; i < 3; i++) {
        s.bullets.push(mkEnemyBullet(e, a + (i * Math.PI * 2) / 3, 220));
      }
      e.shootTimer = 0.12;
    }
  }
}

function mkEnemyBullet(e: Enemy, angle: number, speed: number): Bullet {
  return {
    id: 0, // assigned by caller loop below
    pos: { x: e.pos.x, y: e.pos.y },
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    radius: 6,
    damage: 10,
    fromPlayer: false,
    color: '#f0abfc',
    life: 4,
    trail: [],
  };
}

export interface StepResult {
  waveCleared: boolean;
}

export function step(s: GameState, input: InputState, dt: number): StepResult {
  const result: StepResult = { waveCleared: false };
  if (s.phase !== 'playing') return result;
  s.time += dt;
  s.shake = Math.max(0, s.shake - dt * 50);
  s.flashWhite = Math.max(0, s.flashWhite - dt * 2);
  const p = s.player;
  const st = s.stats;

  // timers
  s.rapidTimer = Math.max(0, s.rapidTimer - dt);
  s.shieldTimer = Math.max(0, s.shieldTimer - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  if (s.bossWarning > 0) {
    s.bossWarning -= dt;
    if (s.bossWarning <= 0 && s.spawnQueue.length > 0 && s.spawnQueue[0] === 'boss') {
      s.spawnQueue.shift();
      s.enemies.push(spawnBoss(s, s.wave));
    }
  }

  // combo decay
  if (s.comboTimer > 0) {
    s.comboTimer -= dt;
    if (s.comboTimer <= 0) s.combo = 0;
  }

  // ---- player movement (dash boosts speed) ----
  const mlen = Math.hypot(input.moveX, input.moveY);
  let vx = 0;
  let vy = 0;
  if (mlen > 0.15) {
    const nx = input.moveX / Math.max(1, mlen);
    const ny = input.moveY / Math.max(1, mlen);
    if (p.dashActive <= 0) {
      vx = nx * st.speed;
      vy = ny * st.speed;
    }
  }
  if (p.dashActive > 0) {
    p.dashActive -= dt;
    vx = p.dashDx * st.speed * 3.2;
    vy = p.dashDy * st.speed * 3.2;
    // dash trail
    if (Math.random() < 0.7) burst(s, p.pos, '#22d3ee', 2, 40, true);
  }
  p.pos.x = Math.max(20, Math.min(ARENA_W - 20, p.pos.x + vx * dt));
  p.pos.y = Math.max(20, Math.min(ARENA_H - 20, p.pos.y + vy * dt));

  // ---- aim & fire ----
  const alen = Math.hypot(input.aimX, input.aimY);
  if (alen > 0.2) p.facing = Math.atan2(input.aimY, input.aimX);
  p.fireCooldown -= dt;
  if (input.firing && alen > 0.2 && p.fireCooldown <= 0) fire(s);

  if (st.regen > 0) p.hp = Math.min(st.maxHp, p.hp + st.regen * dt);
  p.invuln = Math.max(0, p.invuln - dt);

  // ---- spawning ----
  if (s.spawnQueue.length > 0 && s.bossWarning <= 0) {
    s.spawnTimer -= dt;
    if (s.spawnTimer <= 0 && s.enemies.length < 16 + s.wave) {
      const batch = Math.min(3, s.spawnQueue.length);
      for (let i = 0; i < batch; i++) {
        const kind = s.spawnQueue.shift()!;
        if (kind === 'boss') continue;
        s.enemies.push(spawnEnemy(s, kind, s.wave));
      }
      s.spawnTimer = 1.1;
    }
  }

  // ---- enemies ----
  for (const e of s.enemies) {
    e.flash = Math.max(0, e.flash - dt);
    if (e.kind === 'boss') {
      bossStep(s, e, dt);
    } else {
      const dx = p.pos.x - e.pos.x;
      const dy = p.pos.y - e.pos.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      if (e.kind === 'shooter') {
        const want = 330;
        const dir = dist > want + 40 ? 1 : dist < want - 40 ? -1 : 0;
        e.pos.x += nx * e.speed * dir * dt;
        e.pos.y += ny * e.speed * dir * dt;
        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && dist < 580) {
          e.shootTimer = 2.2;
          const base = Math.atan2(ny, nx);
          s.bullets.push({ ...mkEnemyBullet(e, base, 260), id: s.nextId++ });
          sfx.enemyShoot();
        }
      } else {
        e.pos.x += nx * e.speed * dt;
        e.pos.y += ny * e.speed * dt;
      }
      if (dist < e.radius + 14) {
        hurtPlayer(s, e.damage);
        e.pos.x -= nx * 26;
        e.pos.y -= ny * 26;
      }
    }
    // boss touch damage
    if (e.kind === 'boss') {
      const dx = p.pos.x - e.pos.x;
      const dy = p.pos.y - e.pos.y;
      if (Math.hypot(dx, dy) < e.radius + 14) hurtPlayer(s, e.damage);
    }
  }

  // ---- bullets ----
  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i];
    b.trail.push({ x: b.pos.x, y: b.pos.y });
    if (b.trail.length > 6) b.trail.shift();
    b.pos.x += b.vel.x * dt;
    b.pos.y += b.vel.y * dt;
    b.life -= dt;
    let dead = b.life <= 0 || b.pos.x < -40 || b.pos.x > ARENA_W + 40 || b.pos.y < -40 || b.pos.y > ARENA_H + 40;

    if (!dead && b.fromPlayer) {
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.pos.x - b.pos.x;
        const dy = e.pos.y - b.pos.y;
        if (dx * dx + dy * dy < (e.radius + b.radius) * (e.radius + b.radius)) {
          damageEnemy(s, e, b.damage);
          sfx.hit();
          b.pierceUsed = (b.pierceUsed ?? 0) + 1;
          if (b.pierceUsed > st.pierce) dead = true;
          break;
        }
      }
    } else if (!dead && !b.fromPlayer) {
      const dx = p.pos.x - b.pos.x;
      const dy = p.pos.y - b.pos.y;
      if (dx * dx + dy * dy < (14 + b.radius) * (14 + b.radius)) {
        hurtPlayer(s, b.damage);
        dead = true;
      }
    }
    if (dead) s.bullets.splice(i, 1);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);

  // ---- coins ----
  for (let i = s.coinsDrops.length - 1; i >= 0; i--) {
    const c = s.coinsDrops[i];
    c.bob += dt * 6;
    c.pos.x += c.vel.x * dt;
    c.pos.y += c.vel.y * dt;
    c.vel.x *= 1 - 4 * dt;
    c.vel.y *= 1 - 4 * dt;
    const dx = p.pos.x - c.pos.x;
    const dy = p.pos.y - c.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist < st.magnet) {
      const pull = 420 * dt;
      c.pos.x += (dx / (dist || 1)) * pull;
      c.pos.y += (dy / (dist || 1)) * pull;
    }
    if (dist < 24) {
      s.coins += c.value;
      s.score += 1;
      sfx.coin();
      s.coinsDrops.splice(i, 1);
    }
  }

  // ---- power-ups ----
  for (let i = s.powerUps.length - 1; i >= 0; i--) {
    const u = s.powerUps[i];
    u.bob += dt * 4;
    u.life -= dt;
    if (u.life <= 0) {
      s.powerUps.splice(i, 1);
      continue;
    }
    const dx = p.pos.x - u.pos.x;
    const dy = p.pos.y - u.pos.y;
    if (Math.hypot(dx, dy) < 34) {
      applyPower(s, u.kind);
      s.powerUps.splice(i, 1);
    }
  }

  // ---- particles / texts ----
  for (let i = s.particles.length - 1; i >= 0; i--) {
    const pt = s.particles[i];
    pt.pos.x += pt.vel.x * dt;
    pt.pos.y += pt.vel.y * dt;
    pt.vel.x *= 1 - 3 * dt;
    pt.vel.y *= 1 - 3 * dt;
    pt.life -= dt;
    if (pt.life <= 0) s.particles.splice(i, 1);
  }
  for (let i = s.texts.length - 1; i >= 0; i--) {
    const t = s.texts[i];
    t.pos.y -= 40 * dt;
    t.life -= dt;
    if (t.life <= 0) s.texts.splice(i, 1);
  }

  // ---- wave clear ----
  if (s.enemies.length === 0 && s.spawnQueue.length === 0 && s.bossWarning <= 0) {
    result.waveCleared = true;
    s.phase = 'upgrade';
    sfx.waveClear();
    s.pendingUpgrades = pickUpgrades(3);
  }
  return result;
}

const POWER_META: Record<PowerKind, { color: string; label: string }> = {
  heal: { color: '#4ade80', label: '+40 HP' },
  rapid: { color: '#fbbf24', label: 'RAPID FIRE!' },
  nuke: { color: '#f87171', label: 'BOMB +1' },
  shield: { color: '#38bdf8', label: 'SHIELD!' },
};

function applyPower(s: GameState, kind: PowerKind) {
  const meta = POWER_META[kind];
  addText(s, s.player.pos, meta.label, meta.color);
  sfx.pickup();
  burst(s, s.player.pos, meta.color, 18, 220, true);
  if (kind === 'heal') s.player.hp = Math.min(s.stats.maxHp, s.player.hp + 40);
  else if (kind === 'rapid') s.rapidTimer = 6;
  else if (kind === 'nuke') s.bombs = Math.min(5, s.bombs + 1);
  else if (kind === 'shield') s.shieldTimer = 10;
}

export function pickUpgrades(n: number): string[] {
  const pool = [...UPGRADES];
  const out: string[] = [];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    out.push(pool[idx].id);
    pool.splice(idx, 1);
  }
  return out;
}

export function applyUpgrade(s: GameState, id: string) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return;
  def.apply(s.stats);
  if (id === 'hp') s.player.hp = Math.min(s.stats.maxHp, s.player.hp + 30);
  s.pendingUpgrades = [];
  sfx.upgrade();
}

export function continueToNextWave(s: GameState) {
  s.phase = 'playing';
  // refill a bomb every 3 waves (capped)
  if (s.wave % 3 === 0) s.bombs = Math.min(5, s.bombs + 1);
  startWave(s, s.wave + 1);
}

export { BOSS_DEFS };
