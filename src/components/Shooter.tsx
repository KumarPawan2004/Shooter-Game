import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Zap, Trophy, Swords, Heart, Coins, Cloud, CloudOff, Volume2, VolumeX, Pause, Bomb, Wind, User } from 'lucide-react';
import {
  applyUpgrade,
  continueToNextWave,
  newGame,
  step,
  tryDash,
  detonateBomb,
  type GameState,
  type InputState,
} from '@/shooter/engine';
import { render } from '@/shooter/render';
import { ARENA_H, ARENA_W, UPGRADES, bossForWave, isBossWave } from '@/shooter/types';
import { isMuted, setMuted, unlockAudio } from '@/shooter/sound';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const PLAYER_KEY = 'nq-player-id';
const NAME_KEY = 'nq-player-name';
const LOCAL_BEST = 'nq-best-score';

function getPlayerId(): string {
  let id = localStorage.getItem(PLAYER_KEY);
  if (!id) {
    id = 'p-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(PLAYER_KEY, id);
  }
  return id;
}

interface LeaderRow {
  id: string;
  player_name: string;
  best_score: number;
  best_wave: number;
}

export default function Shooter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState>(newGame());
  const inputRef = useRef<InputState>({ moveX: 0, moveY: 0, aimX: 0, aimY: -1, firing: false });
  const keysRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef({ x: 640, y: 200, down: false });
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const pausedRef = useRef(false);

  const [phase, setPhase] = useState<'menu' | 'running' | 'gameover'>('menu');
  const [paused, setPaused] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [upgradeOffer, setUpgradeOffer] = useState(false);
  const [hud, setHud] = useState({ hp: 100, maxHp: 100, score: 0, wave: 1, coins: 0, kills: 0, combo: 0, bombs: 2, dashCd: 0, bossHp: -1, bossMax: 0, rapid: 0, shield: 0 });
  const [best, setBest] = useState(() => Number(localStorage.getItem(LOCAL_BEST) || 0));
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [cloudOk, setCloudOk] = useState<boolean | null>(null);
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || 'Player');
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    setIsTouch('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  const loadLeaders = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('shooter_scores')
      .select('id, player_name, best_score, best_wave')
      .order('best_score', { ascending: false })
      .limit(10);
    if (!error && data) {
      setLeaders(data);
      setCloudOk(true);
    } else {
      setCloudOk(false);
    }
  }, []);

  useEffect(() => {
    loadLeaders();
  }, [loadLeaders]);

  const submitScore = useCallback(
    async (score: number, wave: number) => {
      if (!supabase || score <= 0) return;
      const prevBest = Number(localStorage.getItem(LOCAL_BEST) || 0);
      if (score <= prevBest) return;
      localStorage.setItem(LOCAL_BEST, String(score));
      setBest(score);
      const { error } = await supabase.from('shooter_scores').upsert(
        {
          id: getPlayerId(),
          player_name: name.slice(0, 20) || 'Player',
          best_score: score,
          best_wave: wave,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' },
      );
      setCloudOk(!error);
      loadLeaders();
    },
    [name, loadLeaders],
  );

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keysRef.current.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space') {
        const s = stateRef.current;
        if (s.phase === 'playing' && !pausedRef.current) tryDash(s, inputRef.current);
      }
      if (e.code === 'KeyQ') {
        const s = stateRef.current;
        if (s.phase === 'playing' && !pausedRef.current) detonateBomb(s);
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (stateRef.current.phase === 'playing') setPaused((v) => !v);
      }
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.code);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // mouse
  useEffect(() => {
    const move = (e: MouseEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };
    const down = (e: MouseEvent) => {
      if (e.button === 0) mouseRef.current.down = true;
    };
    const up = (e: MouseEvent) => {
      if (e.button === 0) mouseRef.current.down = false;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mousedown', down);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mousedown', down);
      window.removeEventListener('mouseup', up);
    };
  }, []);

  // touch sticks
  const touchMoveRef = useRef({ active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0, firing: false });
  const touchAimRef = useRef({ active: false, dx: 0, dy: -1, id: -1, ox: 0, oy: 0, firing: false });
  const [stickVis, setStickVis] = useState({ move: { x: 0, y: 0, on: false }, aim: { x: 0, y: 0, on: false } });

  const handleTouchStart = (side: 'move' | 'aim') => (e: React.TouchEvent) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    ref.current = { ...ref.current, active: true, id: t.identifier, ox: t.clientX, oy: t.clientY };
  };

  const handleTouchMove = (side: 'move' | 'aim') => (e: React.TouchEvent) => {
    e.preventDefault();
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    for (const t of Array.from(e.touches)) {
      if (t.identifier === ref.current.id) {
        const dx = t.clientX - ref.current.ox;
        const dy = t.clientY - ref.current.oy;
        const max = 60;
        const len = Math.hypot(dx, dy);
        const cl = len > max ? max / len : 1;
        ref.current.dx = (dx * cl) / max;
        ref.current.dy = (dy * cl) / max;
        if (side === 'aim') ref.current.firing = len > 12;
        setStickVis((v) => ({
          move: side === 'move' ? { x: dx * cl, y: dy * cl, on: true } : v.move,
          aim: side === 'aim' ? { x: dx * cl, y: dy * cl, on: true } : v.aim,
        }));
      }
    }
  };

  const handleTouchEnd = (side: 'move' | 'aim') => (e: React.TouchEvent) => {
    e.preventDefault();
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === ref.current.id) {
        ref.current.active = false;
        ref.current.dx = 0;
        ref.current.dy = 0;
        if (side === 'aim') ref.current.firing = false;
        setStickVis((v) => (side === 'move' ? { ...v, move: { x: 0, y: 0, on: false } } : { ...v, aim: { x: 0, y: 0, on: false } }));
      }
    }
  };

  // game loop
  useEffect(() => {
    if (phase !== 'running') return;
    lastRef.current = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastRef.current) / 1000);
      lastRef.current = now;
      const s = stateRef.current;
      const input = inputRef.current;

      if (s.phase === 'playing' && !pausedRef.current) {
        let kx = 0;
        let ky = 0;
        const k = keysRef.current;
        if (k.has('KeyW') || k.has('ArrowUp')) ky -= 1;
        if (k.has('KeyS') || k.has('ArrowDown')) ky += 1;
        if (k.has('KeyA') || k.has('ArrowLeft')) kx -= 1;
        if (k.has('KeyD') || k.has('ArrowRight')) kx += 1;

        if (touchMoveRef.current.active) {
          input.moveX = touchMoveRef.current.dx;
          input.moveY = touchMoveRef.current.dy;
        } else {
          input.moveX = kx;
          input.moveY = ky;
        }

        if (touchAimRef.current.active) {
          input.aimX = touchAimRef.current.dx;
          input.aimY = touchAimRef.current.dy;
          input.firing = touchAimRef.current.firing;
        } else {
          const canvas = canvasRef.current;
          if (canvas) {
            const rect = canvas.getBoundingClientRect();
            const scale = Math.min(rect.width / ARENA_W, rect.height / ARENA_H);
            const ox = (rect.width - ARENA_W * scale) / 2;
            const oy = (rect.height - ARENA_H * scale) / 2;
            const ax = (mouseRef.current.x - rect.left - ox) / scale;
            const ay = (mouseRef.current.y - rect.top - oy) / scale;
            const dx = ax - s.player.pos.x;
            const dy = ay - s.player.pos.y;
            const len = Math.hypot(dx, dy) || 1;
            input.aimX = dx / len;
            input.aimY = dy / len;
          }
          input.firing = mouseRef.current.down;
        }

        step(s, input, dt);
        if (s.phase === 'upgrade' as GameState['phase']) setUpgradeOffer(true);
      }

      // render always (so pause overlay shows the frozen scene)
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        render(ctx, s, w, h);
      }

      // hud ~10fps
      if (!pausedRef.current) {
        const boss = s.enemies.find((e) => e.kind === 'boss');
        setHud({
          hp: Math.ceil(s.player.hp),
          maxHp: s.stats.maxHp,
          score: s.score,
          wave: s.wave,
          coins: s.coins,
          kills: s.kills,
          combo: s.combo,
          bombs: s.bombs,
          dashCd: s.player.dashCooldown,
          bossHp: boss ? boss.hp : -1,
          bossMax: boss ? boss.maxHp : 0,
          rapid: s.rapidTimer,
          shield: s.shieldTimer,
        });
      }

      if (s.phase === 'gameover') {
        setPhase('gameover');
        submitScore(s.score, s.wave);
        return;
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const start = () => {
    unlockAudio();
    stateRef.current = newGame();
    setUpgradeOffer(false);
    setPaused(false);
    setPhase('running');
  };

  const chooseUpgrade = (id: string) => {
    const s = stateRef.current;
    applyUpgrade(s, id);
    setUpgradeOffer(false);
    continueToNextWave(s);
  };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    setMutedState(m);
    if (!m) unlockAudio();
  };

  const saveName = (n: string) => {
    setName(n);
    localStorage.setItem(NAME_KEY, n.slice(0, 20));
  };

  const boss = isBossWave(hud.wave) && hud.bossHp >= 0 ? bossForWave(hud.wave) : null;

  return (
    <div className="h-screen w-full bg-zinc-950 text-white flex flex-col overflow-hidden">
      {/* HUD */}
      <div className="flex items-center gap-2 sm:gap-3 px-3 py-2 bg-zinc-900 border-b border-white/10 text-sm shrink-0">
        <span className="flex items-center gap-1 font-bold text-cyan-400 tabular-nums">
          <Zap size={15} /> {hud.score}
        </span>
        <span className="flex items-center gap-1 text-white/70 tabular-nums">
          <Swords size={15} /> W{hud.wave}
        </span>
        <span className="hidden sm:flex items-center gap-1 text-amber-400 tabular-nums">
          <Coins size={15} /> {hud.coins}
        </span>
        <span className="flex items-center gap-2 flex-1 max-w-40">
          <Heart size={15} className="text-rose-400 shrink-0" fill="currentColor" />
          <span className="flex-1 h-3 rounded-full bg-black/50 overflow-hidden border border-white/10">
            <span
              className="block h-full bg-gradient-to-r from-rose-500 to-red-400 transition-all duration-150"
              style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
            />
          </span>
        </span>
        {hud.combo >= 3 && (
          <span className="text-amber-400 font-black text-sm tabular-nums animate-pulse">
            x{Math.min(3, 1 + (hud.combo - 1) * 0.1).toFixed(1)}
          </span>
        )}
        {hud.rapid > 0 && <span className="text-amber-300 text-xs font-bold">RF {hud.rapid.toFixed(0)}s</span>}
        {hud.shield > 0 && <span className="text-sky-300 text-xs font-bold">SHLD</span>}
        <button onClick={toggleMute} className="text-white/60 hover:text-white transition-colors" aria-label="Toggle sound">
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        {phase === 'running' && (
          <button onClick={() => setPaused((v) => !v)} className="text-white/60 hover:text-white transition-colors" aria-label="Pause">
            {paused ? <Play size={17} /> : <Pause size={17} />}
          </button>
        )}
        {cloudOk !== null && (cloudOk ? <Cloud size={15} className="text-emerald-400" /> : <CloudOff size={15} className="text-rose-400" />)}
      </div>

      {/* Boss health bar */}
      {boss && phase === 'running' && (
        <div className="px-4 py-1.5 bg-zinc-900/80 border-b border-rose-500/30 shrink-0">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-400 mb-1">
            <span>{boss.name}</span>
            <span className="tabular-nums">{Math.max(0, Math.ceil(hud.bossHp))} / {hud.bossMax}</span>
          </div>
          <div className="h-2.5 rounded-full bg-black/60 overflow-hidden border border-rose-500/30">
            <div
              className="h-full bg-gradient-to-r from-rose-600 via-rose-500 to-amber-400 transition-all duration-150"
              style={{ width: `${Math.max(0, (hud.bossHp / hud.bossMax) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Arena */}
      <div className="relative flex-1 min-h-0">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ touchAction: 'none' }} />

        {/* touch controls */}
        {isTouch && phase === 'running' && !upgradeOffer && !paused && (
          <>
            <div
              className="absolute bottom-4 left-4 w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 border-white/20 bg-white/5"
              onTouchStart={handleTouchStart('move')}
              onTouchMove={handleTouchMove('move')}
              onTouchEnd={handleTouchEnd('move')}
              onTouchCancel={handleTouchEnd('move')}
              style={{ touchAction: 'none' }}
            >
              <div
                className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white/30 border border-white/40"
                style={{ left: '50%', top: '50%', transform: `translate(-50%,-50%) translate(${stickVis.move.x}px, ${stickVis.move.y}px)` }}
              />
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] text-white/40 font-semibold">MOVE</span>
            </div>
            <div
              className="absolute bottom-4 right-4 w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 border-cyan-400/40 bg-cyan-400/10"
              onTouchStart={handleTouchStart('aim')}
              onTouchMove={handleTouchMove('aim')}
              onTouchEnd={handleTouchEnd('aim')}
              onTouchCancel={handleTouchEnd('aim')}
              style={{ touchAction: 'none' }}
            >
              <div
                className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-cyan-400/40 border border-cyan-300/50"
                style={{ left: '50%', top: '50%', transform: `translate(-50%,-50%) translate(${stickVis.aim.x}px, ${stickVis.aim.y}px)` }}
              />
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] text-cyan-300/60 font-semibold">AIM+FIRE</span>
            </div>
            {/* dash + bomb buttons */}
            <div className="absolute bottom-40 right-4 flex flex-col gap-3">
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  tryDash(stateRef.current, inputRef.current);
                }}
                className={`w-14 h-14 rounded-full border-2 flex items-center justify-center font-black text-[10px] transition-colors ${
                  hud.dashCd > 0 ? 'border-white/10 bg-white/5 text-white/30' : 'border-cyan-400/60 bg-cyan-400/20 text-cyan-300'
                }`}
                style={{ touchAction: 'none' }}
              >
                <Wind size={22} />
              </button>
              <button
                onTouchStart={(e) => {
                  e.preventDefault();
                  detonateBomb(stateRef.current);
                }}
                className={`w-14 h-14 rounded-full border-2 flex items-center justify-center transition-colors ${
                  hud.bombs > 0 ? 'border-rose-400/60 bg-rose-400/20 text-rose-300' : 'border-white/10 bg-white/5 text-white/30'
                }`}
                style={{ touchAction: 'none' }}
              >
                <span className="relative">
                  <Bomb size={22} />
                  <span className="absolute -top-2 -right-2 text-[10px] font-black text-white">{hud.bombs}</span>
                </span>
              </button>
            </div>
          </>
        )}

        {/* desktop hints */}
        {!isTouch && phase === 'running' && !paused && !upgradeOffer && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-white/30 pointer-events-none">
            WASD move · mouse aim · hold click shoot · SPACE dash · Q bomb · P pause
          </div>
        )}

        {/* pause overlay */}
        {paused && phase === 'running' && !upgradeOffer && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80">
            <div className="text-center">
              <h2 className="font-black text-3xl text-white">PAUSED</h2>
              <button
                onClick={() => setPaused(false)}
                className="mt-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black px-8 py-3 inline-flex items-center gap-2"
              >
                <Play size={18} fill="currentColor" /> RESUME
              </button>
              <button onClick={() => setPhase('menu')} className="mt-3 block mx-auto text-white/50 hover:text-white text-sm underline">
                Quit to menu
              </button>
            </div>
          </div>
        )}

        {/* upgrade picker */}
        {upgradeOffer && phase === 'running' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 overflow-y-auto">
            <div className="w-full max-w-md py-6">
              <h2 className="text-center font-black text-2xl text-amber-400">Wave {hud.wave} cleared!</h2>
              <p className="text-center text-sm text-white/60 mt-1">Choose your power-up:</p>
              <div className="mt-4 space-y-2">
                {stateRef.current.pendingUpgrades.map((uid) => {
                  const u = UPGRADES.find((x) => x.id === uid);
                  if (!u) return null;
                  return (
                    <button
                      key={u.id}
                      onClick={() => chooseUpgrade(u.id)}
                      className="w-full flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 p-4 text-left transition-all active:scale-[0.98]"
                    >
                      <span className="text-2xl">{u.icon}</span>
                      <span>
                        <span className="block font-bold text-white">{u.name}</span>
                        <span className="block text-xs text-white/60">{u.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* menu */}
        {phase === 'menu' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4 overflow-y-auto">
            <div className="w-full max-w-md text-center py-6">
              <h1 className="font-black text-4xl sm:text-5xl tracking-tight">
                <span className="text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.7)]">NEON</span>{' '}
                <span className="text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.7)]">STRIKE</span>
              </h1>
              <p className="text-white/60 text-sm mt-2 leading-relaxed">
                Survive endless waves. Grab power-ups. Kill bosses every 5th wave.
                <br />
                <span className="text-white/40 text-xs">Chain kills fast for combo multipliers up to ×3.</span>
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <User size={16} className="text-white/40" />
                <input
                  value={name}
                  onChange={(e) => saveName(e.target.value)}
                  maxLength={20}
                  placeholder="Your name"
                  className="rounded-lg bg-white/10 border border-white/20 px-3 py-2 text-sm text-white text-center w-44 outline-none focus:border-cyan-400"
                />
              </div>
              <button
                onClick={start}
                className="mt-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black text-lg px-10 py-3 inline-flex items-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Play size={20} fill="currentColor" /> PLAY
              </button>
              <div className="mt-6 text-left">
                <h3 className="flex items-center gap-2 font-bold text-amber-400 text-sm">
                  <Trophy size={15} /> Top players {cloudOk === false && <span className="text-white/40 font-normal">(offline)</span>}
                </h3>
                <div className="mt-2 space-y-1">
                  {leaders.length === 0 && <p className="text-xs text-white/40">No scores yet — be the first!</p>}
                  {leaders.map((l, i) => (
                    <div key={l.id} className="flex items-center gap-2 text-sm bg-white/5 rounded-lg px-3 py-1.5">
                      <span className="w-6 text-white/40 font-bold tabular-nums">#{i + 1}</span>
                      <span className="flex-1 truncate">{l.player_name}</span>
                      <span className="text-white/50 text-xs">W{l.best_wave}</span>
                      <span className="font-bold text-cyan-400 tabular-nums">{l.best_score}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* game over */}
        {phase === 'gameover' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-4">
            <div className="w-full max-w-sm text-center">
              <h2 className="font-black text-3xl text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.6)]">GAME OVER</h2>
              <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div className="rounded-xl bg-white/5 p-3">
                  <div className="text-white/50 text-[11px]">SCORE</div>
                  <div className="font-black text-cyan-400 text-xl tabular-nums">{hud.score}</div>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <div className="text-white/50 text-[11px]">WAVE</div>
                  <div className="font-black text-white text-xl tabular-nums">{hud.wave}</div>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <div className="text-white/50 text-[11px]">BEST COMBO</div>
                  <div className="font-black text-amber-400 text-xl tabular-nums">{stateRef.current.bestCombo}</div>
                </div>
              </div>
              {hud.score >= best && hud.score > 0 && <p className="mt-3 text-amber-400 font-bold text-sm animate-pulse">New personal best!</p>}
              <button
                onClick={start}
                className="mt-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black text-lg px-8 py-3 inline-flex items-center gap-2 transition-colors active:scale-[0.98]"
              >
                <RotateCcw size={18} /> PLAY AGAIN
              </button>
              <button onClick={() => setPhase('menu')} className="mt-3 block mx-auto text-white/50 hover:text-white text-sm underline">
                Back to menu
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
