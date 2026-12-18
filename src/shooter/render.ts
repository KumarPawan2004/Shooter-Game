import { ARENA_H, ARENA_W, type Enemy } from './types';
import type { GameState } from './engine';

// pre-generated starfield
const STARS = Array.from({ length: 70 }, () => ({
  x: Math.random() * ARENA_W,
  y: Math.random() * ARENA_H,
  s: 0.5 + Math.random() * 1.5,
  tw: Math.random() * Math.PI * 2,
}));

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, time: number) {
  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, e.radius * 0.75, e.radius * 0.9, e.radius * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = e.flash > 0 ? '#ffffff' : e.color;

  if (e.kind === 'boss') {
    // rotating spiked ring + core
    const r = e.radius;
    ctx.rotate(time * 0.6);
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 25;
    ctx.fillStyle = body;
    ctx.beginPath();
    const spikes = 10;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.72;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.rotate(-time * 0.6);
    // core
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3 * (1 + Math.sin(time * 5) * 0.15), 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 'chaser') {
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = body;
    const r = e.radius * (1 + Math.sin(time * 6 + e.id) * 0.06);
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  } else if (e.kind === 'speeder') {
    ctx.fillStyle = body;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -e.radius * 1.5);
    ctx.lineTo(e.radius * 0.8, e.radius);
    ctx.lineTo(-e.radius * 0.8, e.radius);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  } else if (e.kind === 'shooter') {
    ctx.fillStyle = body;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * e.radius, Math.sin(a) * e.radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f0abfc';
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // tank
    ctx.fillStyle = body;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 10;
    ctx.fillRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-e.radius * 0.5, -e.radius * 0.5, e.radius, e.radius);
  }

  if (e.hp < e.maxHp && e.kind !== 'boss') {
    const w = e.radius * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(-w / 2, -e.radius - 12, w, 4);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-w / 2, -e.radius - 12, w * Math.max(0, e.hp / e.maxHp), 4);
  }
  ctx.restore();
}

export function getCameraTransform(s: GameState, canvasW: number, canvasH: number) {
  if (canvasW <= 0 || canvasH <= 0) return { scale: 1, ox: 0, oy: 0 };
  const isCompact = canvasW < 900 || canvasH < 500;
  let scale: number;
  if (!isCompact) {
    scale = Math.min(canvasW / ARENA_W, canvasH / ARENA_H);
  } else if (canvasH > canvasW) {
    scale = Math.min(1.05, Math.max(canvasW / 600, canvasH / ARENA_H));
  } else {
    scale = Math.min(1.05, Math.max(canvasW / 860, canvasH / 520));
  }

  const worldW = ARENA_W * scale;
  const worldH = ARENA_H * scale;

  const ox =
    worldW <= canvasW
      ? (canvasW - worldW) / 2
      : Math.min(0, Math.max(canvasW - worldW, canvasW / 2 - s.player.pos.x * scale));
  const oy =
    worldH <= canvasH
      ? (canvasH - worldH) / 2
      : Math.min(0, Math.max(canvasH - worldH, canvasH / 2 - s.player.pos.y * scale));

  return { scale, ox, oy };
}

export function render(ctx: CanvasRenderingContext2D, s: GameState, canvasW: number, canvasH: number) {
  if (canvasW <= 0 || canvasH <= 0) return;
  const { scale, ox, oy } = getCameraTransform(s, canvasW, canvasH);
  const sx = (Math.random() - 0.5) * s.shake;
  const sy = (Math.random() - 0.5) * s.shake;

  ctx.fillStyle = '#07070d';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.save();
  ctx.translate(ox + sx, oy + sy);
  ctx.scale(scale, scale);

  // floor
  const grad = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 100, ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.7);
  grad.addColorStop(0, '#12121e');
  grad.addColorStop(1, '#0a0a12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  // twinkling stars
  for (const st of STARS) {
    ctx.globalAlpha = 0.25 + Math.abs(Math.sin(s.time * 0.8 + st.tw)) * 0.4;
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(st.x, st.y, st.s, st.s);
  }
  ctx.globalAlpha = 1;

  // grid
  ctx.strokeStyle = 'rgba(120,200,255,0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= ARENA_W; x += 64) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA_H);
  }
  for (let y = 0; y <= ARENA_H; y += 64) {
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_W, y);
  }
  ctx.stroke();

  // animated border
  const borderHue = (s.time * 40) % 360;
  ctx.strokeStyle = `hsla(${borderHue}, 80%, 60%, 0.5)`;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, ARENA_W - 3, ARENA_H - 3);

  // coins
  for (const c of s.coinsDrops) {
    const bobY = Math.sin(c.bob) * 3;
    ctx.fillStyle = '#fbbf24';
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(c.pos.x, c.pos.y + bobY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(c.pos.x, c.pos.y + bobY, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // power-ups
  const powerIcons: Record<string, string> = { heal: '+', rapid: 'R', nuke: 'B', shield: 'S' };
  for (const u of s.powerUps) {
    const colors: Record<string, string> = { heal: '#4ade80', rapid: '#fbbf24', nuke: '#f87171', shield: '#38bdf8' };
    const col = colors[u.kind];
    const pulse = 1 + Math.sin(u.bob) * 0.12;
    const fade = u.life < 3 ? (Math.floor(u.life * 6) % 2 === 0 ? 0.4 : 1) : 1;
    ctx.globalAlpha = fade;
    ctx.save();
    ctx.translate(u.pos.x, u.pos.y + Math.sin(u.bob) * 4);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0a0a0f';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(powerIcons[u.kind], 0, 1);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // particles (glowing ones with shadow)
  for (const pt of s.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    if (pt.glow) {
      ctx.shadowColor = pt.color;
      ctx.shadowBlur = 8;
    }
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.pos.x - pt.size / 2, pt.pos.y - pt.size / 2, pt.size, pt.size);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;

  // enemies
  for (const e of s.enemies) drawEnemy(ctx, e, s.time);

  // bullets with trails
  for (const b of s.bullets) {
    if (b.trail.length > 1) {
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = b.radius * 1.2;
      ctx.beginPath();
      ctx.moveTo(b.trail[0].x, b.trail[0].y);
      for (let i = 1; i < b.trail.length; i++) ctx.lineTo(b.trail[i].x, b.trail[i].y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(b.pos.x, b.pos.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // player
  const p = s.player;
  const blink = p.invuln > 0 && Math.floor(s.time * 14) % 2 === 0;
  // shield bubble
  if (s.shieldTimer > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.5 + Math.sin(s.time * 8) * 0.2;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.translate(p.pos.x, p.pos.y);
  ctx.rotate(p.facing + Math.PI / 2);
  if (!blink) {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-3, -27, 6, 17);
    ctx.fillStyle = '#22d3ee';
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(14, 13);
    ctx.lineTo(0, 6);
    ctx.lineTo(-14, 13);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0e7490';
    ctx.beginPath();
    ctx.arc(0, -4, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // dash cooldown ring around player
  if (p.dashCooldown > 0) {
    ctx.strokeStyle = 'rgba(34,211,238,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, 20, -Math.PI / 2, -Math.PI / 2 + (1 - p.dashCooldown / 2) * Math.PI * 2);
    ctx.stroke();
  }

  // aim line
  ctx.strokeStyle = 'rgba(103,232,249,0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(p.pos.x + Math.cos(p.facing) * 22, p.pos.y + Math.sin(p.facing) * 22);
  ctx.lineTo(p.pos.x + Math.cos(p.facing) * 70, p.pos.y + Math.sin(p.facing) * 70);
  ctx.stroke();

  // floating texts
  ctx.textAlign = 'center';
  for (const t of s.texts) {
    ctx.globalAlpha = Math.min(1, t.life * 2);
    ctx.font = 'bold 17px sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeText(t.text, t.pos.x, t.pos.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.pos.x, t.pos.y);
  }
  ctx.globalAlpha = 1;

  // rapid fire aura hint
  if (s.rapidTimer > 0) {
    ctx.strokeStyle = `rgba(251,191,36,${0.3 + Math.sin(s.time * 10) * 0.15})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, 30, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  // off-screen enemy / boss indicators when camera is zoomed on compact screens
  const viewLeft = -ox / scale;
  const viewRight = (canvasW - ox) / scale;
  const viewTop = -oy / scale;
  const viewBottom = (canvasH - oy) / scale;
  for (const e of s.enemies) {
    if (
      e.pos.x >= viewLeft - 10 &&
      e.pos.x <= viewRight + 10 &&
      e.pos.y >= viewTop - 10 &&
      e.pos.y <= viewBottom + 10
    ) {
      continue;
    }
    const ex = ox + e.pos.x * scale;
    const ey = oy + e.pos.y * scale;
    const pad = 12;
    const ix = Math.max(pad, Math.min(canvasW - pad, ex));
    const iy = Math.max(pad, Math.min(canvasH - pad, ey));
    const ang = Math.atan2(ey - iy, ex - ix);
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(ang);
    ctx.fillStyle = e.color;
    ctx.globalAlpha = e.kind === 'boss' ? 0.95 : 0.72;
    const sz = e.kind === 'boss' ? 9 : 5.5;
    ctx.beginPath();
    ctx.moveTo(sz, 0);
    ctx.lineTo(-sz * 0.7, -sz * 0.65);
    ctx.lineTo(-sz * 0.7, sz * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // full-screen white flash (bomb / boss death)
  if (s.flashWhite > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.8, s.flashWhite)})`;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // boss warning banner
  if (s.bossWarning > 0) {
    const alpha = 0.6 + Math.sin(s.time * 12) * 0.4;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = '#f43f5e';
    const fontSize = Math.max(20, Math.min(42, Math.floor(canvasW * 0.065)));
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('⚠ BOSS INCOMING ⚠', canvasW / 2, canvasH * 0.3);
    ctx.globalAlpha = 1;
  }
}
