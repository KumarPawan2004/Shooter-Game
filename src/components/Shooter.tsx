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
import { getCameraTransform, render } from '@/shooter/render';
import { UPGRADES, bossForWave, isBossWave } from '@/shooter/types';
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
  const [isTouch, setIsTouch] = useState(() => {
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    return Boolean(coarse || (typeof window !== 'undefined' && 'ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth <= 1024));
  });
  const isTouchRef = useRef(isTouch);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    isTouchRef.current = isTouch;
  }, [isTouch]);

  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    const onMq = (e: MediaQueryListEvent) => setIsTouch(e.matches);
    mq?.addEventListener('change', onMq);

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') setIsTouch(true);
      else if (e.pointerType === 'mouse') setIsTouch(false);
    };
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    return () => {
      mq?.removeEventListener('change', onMq);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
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
      if (score <= 0) return;
      const prevBest = Number(localStorage.getItem(LOCAL_BEST) || 0);
      if (score > prevBest) {
        localStorage.setItem(LOCAL_BEST, String(score));
        setBest(score);
      }
      if (!supabase || score <= prevBest) return;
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
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyQ'].includes(e.code)) {
        setIsTouch(false);
      }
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
  const touchAimRef = useRef({ active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0, firing: false });
  const lastTouchAimRef = useRef({ x: 0, y: -1 });
  const [stickVis, setStickVis] = useState({
    move: { x: 0, y: 0, on: false },
    aim: { x: 0, y: 0, on: false, firing: false },
  });

  const resetInputs = useCallback(() => {
    keysRef.current.clear();
    mouseRef.current.down = false;
    touchMoveRef.current = { active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0, firing: false };
    touchAimRef.current = { active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0, firing: false };
    setStickVis({ move: { x: 0, y: 0, on: false }, aim: { x: 0, y: 0, on: false, firing: false } });
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && phase === 'running' && !upgradeOffer) {
        resetInputs();
        setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [phase, upgradeOffer, resetInputs]);

  useEffect(() => {
    if (paused || upgradeOffer || phase !== 'running') {
      resetInputs();
    }
  }, [paused, upgradeOffer, phase, resetInputs]);

  const updateStickFromTouch = (side: 'move' | 'aim', clientX: number, clientY: number, ox: number, oy: number) => {
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    const dx = clientX - ox;
    const dy = clientY - oy;
    const max = 52;
    const len = Math.hypot(dx, dy);
    const cl = len > max ? max / len : 1;
    const deadzone = side === 'move' ? 8 : 10;
    const nx = len > deadzone ? (side === 'aim' ? dx / len : (dx * cl) / max) : 0;
    const ny = len > deadzone ? (side === 'aim' ? dy / len : (dy * cl) / max) : 0;
    const firing = side === 'aim' && len > deadzone;
    ref.current.dx = nx;
    ref.current.dy = ny;
    if (side === 'aim') {
      ref.current.firing = firing;
      if (len > deadzone) {
        lastTouchAimRef.current = { x: dx / len, y: dy / len };
      }
    }
    setStickVis((v) =>
      side === 'move'
        ? { ...v, move: { x: dx * cl, y: dy * cl, on: true } }
        : { ...v, aim: { x: dx * cl, y: dy * cl, on: true, firing } },
    );
  };

  const handleTouchStart = (side: 'move' | 'aim') => (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    const otherId = side === 'move' ? touchAimRef.current.id : touchMoveRef.current.id;
    const t = Array.from(e.changedTouches).find((touch) => touch.identifier !== otherId) ?? e.changedTouches[0];
    if (!t) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    ref.current = { active: true, id: t.identifier, ox, oy, dx: 0, dy: 0, firing: false };
    updateStickFromTouch(side, t.clientX, t.clientY, ox, oy);
  };

  const handleTouchMove = (side: 'move' | 'aim') => (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    for (const t of Array.from(e.touches)) {
      if (t.identifier === ref.current.id) {
        updateStickFromTouch(side, t.clientX, t.clientY, ref.current.ox, ref.current.oy);
        break;
      }
    }
  };

  const handleTouchEnd = (side: 'move' | 'aim') => (e: React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const ref = side === 'move' ? touchMoveRef : touchAimRef;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === ref.current.id) {
        ref.current = { active: false, dx: 0, dy: 0, id: -1, ox: 0, oy: 0, firing: false };
        setStickVis((v) =>
          side === 'move'
            ? { ...v, move: { x: 0, y: 0, on: false } }
            : { ...v, aim: { x: 0, y: 0, on: false, firing: false } },
        );
        break;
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

        if (isTouchRef.current) {
          const aimLen = Math.hypot(touchAimRef.current.dx, touchAimRef.current.dy);
          if (touchAimRef.current.active && aimLen > 0.15) {
            input.aimX = touchAimRef.current.dx;
            input.aimY = touchAimRef.current.dy;
            input.firing = touchAimRef.current.firing;
          } else {
            input.aimX = lastTouchAimRef.current.x;
            input.aimY = lastTouchAimRef.current.y;
            input.firing = false;
          }
        } else {
          const canvas = canvasRef.current;
          if (canvas) {
            const rect = canvas.getBoundingClientRect();
            const { scale, ox, oy } = getCameraTransform(s, rect.width, rect.height);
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
    lastTouchAimRef.current = { x: 0, y: -1 };
    resetInputs();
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
  const isPortraitTouch = isTouch && viewport.h > viewport.w;
  const showTouchControls = isTouch && phase === 'running' && !upgradeOffer && !paused;

  const stickSize = isPortraitTouch ? 'w-24 h-24 min-[380px]:w-28 min-[380px]:h-28' : 'w-24 h-24 sm:w-28 sm:h-28';
  const nubSize = isPortraitTouch ? 'w-11 h-11 min-[380px]:w-12 min-[380px]:h-12' : 'w-11 h-11 sm:w-12 sm:h-12';

  const moveStick = (
    <div
      className="p-2"
      onTouchStart={handleTouchStart('move')}
      onTouchMove={handleTouchMove('move')}
      onTouchEnd={handleTouchEnd('move')}
      onTouchCancel={handleTouchEnd('move')}
      style={{ touchAction: 'none' }}
    >
      <div
        className={`relative ${stickSize} rounded-full border-2 backdrop-blur-[2px] transition-colors ${
          stickVis.move.on ? 'border-white/50 bg-white/10' : 'border-white/25 bg-white/5'
        }`}
      >
        <div
          className={`absolute ${nubSize} rounded-full border transition-colors ${
            stickVis.move.on ? 'bg-white/45 border-white/70 shadow-lg' : 'bg-white/25 border-white/40'
          }`}
          style={{ left: '50%', top: '50%', transform: `translate(-50%,-50%) translate(${stickVis.move.x}px, ${stickVis.move.y}px)` }}
        />
        <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] tracking-wider text-white/55 font-bold pointer-events-none">
          MOVE
        </span>
      </div>
    </div>
  );

  const aimStick = (
    <div
      className="p-2"
      onTouchStart={handleTouchStart('aim')}
      onTouchMove={handleTouchMove('aim')}
      onTouchEnd={handleTouchEnd('aim')}
      onTouchCancel={handleTouchEnd('aim')}
      style={{ touchAction: 'none' }}
    >
      <div
        className={`relative ${stickSize} rounded-full border-2 backdrop-blur-[2px] transition-colors ${
          stickVis.aim.firing
            ? 'border-cyan-300/85 bg-cyan-400/20 shadow-[0_0_20px_rgba(34,211,238,0.28)]'
            : stickVis.aim.on
              ? 'border-cyan-400/60 bg-cyan-400/15'
              : 'border-cyan-400/35 bg-cyan-400/10'
        }`}
      >
        <div
          className={`absolute ${nubSize} rounded-full border transition-colors ${
            stickVis.aim.firing ? 'bg-cyan-300/65 border-cyan-100 shadow-lg' : 'bg-cyan-400/35 border-cyan-300/55'
          }`}
          style={{ left: '50%', top: '50%', transform: `translate(-50%,-50%) translate(${stickVis.aim.x}px, ${stickVis.aim.y}px)` }}
        />
        <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] tracking-wider text-cyan-300/80 font-bold whitespace-nowrap pointer-events-none">
          AIM · FIRE
        </span>
      </div>
    </div>
  );

  const actionButtons = (
    <div className={`flex ${isPortraitTouch ? 'flex-col gap-2.5' : 'flex-row gap-2.5'} items-center justify-center`}>
      <button
        onTouchStart={(e) => {
          e.preventDefault();
          e.stopPropagation();
          tryDash(stateRef.current, inputRef.current);
        }}
        aria-label="Dash"
        className={`w-[52px] h-[52px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 font-black text-[9px] tracking-wide backdrop-blur-sm shadow-lg transition-transform active:scale-95 ${
          hud.dashCd > 0 ? 'border-white/15 bg-zinc-900/75 text-white/40' : 'border-cyan-400/75 bg-cyan-500/20 text-cyan-200'
        }`}
        style={{ touchAction: 'none' }}
      >
        <Wind size={17} />
        <span className="tabular-nums leading-none">{hud.dashCd > 0 ? `${hud.dashCd.toFixed(1)}s` : 'DASH'}</span>
      </button>
      <button
        onTouchStart={(e) => {
          e.preventDefault();
          e.stopPropagation();
          detonateBomb(stateRef.current);
        }}
        aria-label="Bomb"
        className={`relative w-[52px] h-[52px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 font-black text-[9px] tracking-wide backdrop-blur-sm shadow-lg transition-transform active:scale-95 ${
          hud.bombs > 0 ? 'border-rose-400/75 bg-rose-500/20 text-rose-200' : 'border-white/15 bg-zinc-900/75 text-white/35'
        }`}
        style={{ touchAction: 'none' }}
      >
        <Bomb size={17} />
        <span className="leading-none">BOMB</span>
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center tabular-nums shadow">
          {hud.bombs}
        </span>
      </button>
    </div>
  );

  return (
    <div className="h-[100dvh] w-full bg-zinc-950 text-white flex flex-col overflow-hidden select-none">
      {/* HUD */}
      <div className="flex items-center gap-2 sm:gap-3 pt-[max(0.45rem,env(safe-area-inset-top))] pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-2 bg-zinc-900/95 backdrop-blur-md border-b border-white/10 text-xs sm:text-sm shrink-0">
        <span className="flex items-center gap-1 font-bold text-cyan-400 tabular-nums shrink-0">
          <Zap size={15} /> {hud.score}
        </span>
        <span className="flex items-center gap-1 text-white/80 font-semibold tabular-nums shrink-0">
          <Swords size={15} /> W{hud.wave}
        </span>
        <span className="flex items-center gap-1 text-amber-400 font-semibold tabular-nums shrink-0">
          <Coins size={14} /> {hud.coins}
        </span>
        <span className="flex items-center gap-1.5 flex-1 min-w-[68px] max-w-44">
          <Heart size={15} className="text-rose-400 shrink-0" fill="currentColor" />
          <span className="relative flex-1 h-3.5 sm:h-3 rounded-full bg-black/60 overflow-hidden border border-white/10">
            <span
              className="block h-full bg-gradient-to-r from-rose-500 to-red-400 transition-all duration-150"
              style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
            />
            <span className="sm:hidden absolute inset-0 flex items-center justify-center text-[9px] font-bold text-white/90 tabular-nums leading-none">
              {hud.hp}
            </span>
          </span>
          <span className="hidden sm:inline text-[11px] text-white/60 tabular-nums shrink-0">
            {hud.hp}/{hud.maxHp}
          </span>
        </span>
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          <button
            onClick={toggleMute}
            className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-white/75 hover:text-white flex items-center justify-center transition-colors active:scale-95"
            aria-label="Toggle sound"
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          {phase === 'running' && (
            <button
              onClick={() => setPaused((v) => !v)}
              className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-white/75 hover:text-white flex items-center justify-center transition-colors active:scale-95"
              aria-label="Pause"
            >
              {paused ? <Play size={17} /> : <Pause size={17} />}
            </button>
          )}
          {cloudOk !== null && (
            <span className="hidden sm:flex items-center justify-center pl-0.5" title={cloudOk ? 'Leaderboard online' : 'Leaderboard offline'}>
              {cloudOk ? <Cloud size={15} className="text-emerald-400" /> : <CloudOff size={15} className="text-rose-400" />}
            </span>
          )}
        </div>
      </div>

      {/* Arena */}
      <div className="relative flex-1 min-h-0">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ touchAction: 'none' }} />

        {/* Floating Boss Bar + Active Buffs / Combo */}
        {phase === 'running' && !paused && !upgradeOffer && (
          <div className="absolute top-2 inset-x-2.5 sm:inset-x-4 z-10 flex flex-col items-center gap-1.5 pointer-events-none">
            {boss && (
              <div className="w-full max-w-md rounded-xl bg-zinc-950/75 backdrop-blur-sm border border-rose-500/35 px-3 py-1.5 shadow-lg">
                <div className="flex items-center justify-between text-[11px] font-bold text-rose-400 mb-1">
                  <span className="truncate pr-2">{boss.name}</span>
                  <span className="tabular-nums shrink-0">{Math.max(0, Math.ceil(hud.bossHp))} / {hud.bossMax}</span>
                </div>
                <div className="h-2 rounded-full bg-black/70 overflow-hidden border border-rose-500/30">
                  <div
                    className="h-full bg-gradient-to-r from-rose-600 via-rose-500 to-amber-400 transition-all duration-150"
                    style={{ width: `${Math.max(0, (hud.bossHp / hud.bossMax) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {(hud.combo >= 3 || hud.rapid > 0 || hud.shield > 0) && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {hud.combo >= 3 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black text-[11px] tabular-nums animate-pulse backdrop-blur-sm">
                    COMBO x{Math.min(3, 1 + (hud.combo - 1) * 0.1).toFixed(1)}
                  </span>
                )}
                {hud.rapid > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold tabular-nums backdrop-blur-sm">
                    RAPID {hud.rapid.toFixed(0)}s
                  </span>
                )}
                {hud.shield > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[11px] font-bold backdrop-blur-sm">
                    SHIELD
                  </span>
                )}
              </div>
            )}

            {isTouch && hud.wave === 1 && hud.kills === 0 && !boss && (
              <div className="px-3 py-1 rounded-full bg-zinc-900/80 border border-white/10 text-[11px] text-white/80 whitespace-nowrap backdrop-blur-sm">
                Left stick: Move · Right stick: Aim &amp; Shoot
              </div>
            )}
          </div>
        )}

        {/* Landscape / tablet floating touch controls */}
        {showTouchControls && !isPortraitTouch && (
          <>
            <div className="absolute bottom-[max(0.35rem,env(safe-area-inset-bottom))] left-[max(0.35rem,env(safe-area-inset-left))]">
              {moveStick}
            </div>
            <div className="absolute bottom-[max(0.35rem,env(safe-area-inset-bottom))] right-[max(0.35rem,env(safe-area-inset-right))]">
              {aimStick}
            </div>
            <div className="absolute bottom-[max(0.85rem,env(safe-area-inset-bottom))] right-[7.75rem] sm:right-[9rem]">
              {actionButtons}
            </div>
          </>
        )}

        {/* desktop hints */}
        {!isTouch && phase === 'running' && !paused && !upgradeOffer && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-white/35 pointer-events-none whitespace-nowrap">
            WASD move · mouse aim · hold click shoot · SPACE dash · Q bomb · P pause
          </div>
        )}

        {/* pause overlay */}
        {paused && phase === 'running' && !upgradeOffer && (
          <div className="absolute inset-0 z-30 flex flex-col items-center overflow-y-auto bg-black/80 backdrop-blur-sm p-4">
            <div className="my-auto w-full max-w-xs rounded-2xl border border-white/10 bg-zinc-900/90 p-6 text-center shadow-2xl">
              <h2 className="font-black text-3xl text-white">PAUSED</h2>
              <button
                onClick={() => setPaused(false)}
                className="mt-5 w-full min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black px-6 py-3 inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Play size={18} fill="currentColor" /> RESUME
              </button>
              <button
                onClick={start}
                className="mt-2.5 w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold px-6 py-2.5 inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <RotateCcw size={16} /> RESTART
              </button>
              <button
                onClick={() => setPhase('menu')}
                className="mt-3 w-full min-h-[40px] text-white/60 hover:text-white text-sm underline"
              >
                Quit to menu
              </button>
            </div>
          </div>
        )}

        {/* upgrade picker */}
        {upgradeOffer && phase === 'running' && (
          <div className="absolute inset-0 z-30 flex flex-col items-center overflow-y-auto bg-black/85 backdrop-blur-sm p-4">
            <div className="my-auto w-full max-w-lg py-2">
              <h2 className="text-center font-black text-2xl sm:text-3xl text-amber-400">Wave {hud.wave} cleared!</h2>
              <p className="text-center text-xs sm:text-sm text-white/60 mt-1">Choose your power-up:</p>
              <div className="mt-4 grid grid-cols-1 [@media(max-height:540px)]:grid-cols-3 gap-2.5">
                {stateRef.current.pendingUpgrades.map((uid) => {
                  const u = UPGRADES.find((x) => x.id === uid);
                  if (!u) return null;
                  return (
                    <button
                      key={u.id}
                      onClick={() => chooseUpgrade(u.id)}
                      className="w-full min-h-[60px] flex items-center gap-3 rounded-xl border border-white/15 bg-zinc-900/90 hover:bg-white/15 hover:border-cyan-400/50 p-3.5 sm:p-4 text-left transition-all active:scale-[0.98]"
                    >
                      <span className="text-2xl shrink-0">{u.icon}</span>
                      <span className="min-w-0">
                        <span className="block font-bold text-sm sm:text-base text-white">{u.name}</span>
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
          <div className="absolute inset-0 z-30 flex flex-col items-center overflow-y-auto bg-zinc-950/85 backdrop-blur-sm px-3.5 py-4 sm:py-6">
            <div className="my-auto w-full max-w-md [@media(max-height:500px)]:max-w-2xl rounded-2xl border border-white/10 bg-zinc-900/85 p-4 sm:p-6 shadow-2xl text-center">
              <div className="[@media(max-height:500px)]:grid [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:gap-5 [@media(max-height:500px)]:items-center">
                <div>
                  <h1 className="font-black text-4xl sm:text-5xl tracking-tight">
                    <span className="text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.7)]">NEON</span>{' '}
                    <span className="text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.7)]">STRIKE</span>
                  </h1>
                  <p className="text-white/65 text-xs sm:text-sm mt-2 leading-relaxed">
                    Survive endless waves. Grab power-ups. Defeat bosses every 5th wave.
                    <br />
                    <span className="text-white/45 text-[11px] sm:text-xs">Chain kills fast for combo multipliers up to ×3.</span>
                  </p>

                  <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                    <div className="flex items-center gap-2 rounded-xl bg-white/5 border border-white/15 px-3 py-2 focus-within:border-cyan-400">
                      <User size={16} className="text-white/40 shrink-0" />
                      <input
                        value={name}
                        onChange={(e) => saveName(e.target.value)}
                        maxLength={20}
                        placeholder="Your name"
                        className="bg-transparent text-sm text-white w-full sm:w-32 outline-none text-center sm:text-left"
                      />
                    </div>
                    <button
                      onClick={start}
                      className="min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black text-base sm:text-lg px-8 py-2.5 inline-flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(34,211,238,0.3)] transition-all active:scale-[0.98]"
                    >
                      <Play size={19} fill="currentColor" /> PLAY
                    </button>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-white/65">
                    {isTouch ? (
                      <>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Left Stick: Move</span>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Right Stick: Aim &amp; Fire</span>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Dash &amp; Bomb Buttons</span>
                      </>
                    ) : (
                      <>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">WASD: Move</span>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Mouse: Aim &amp; Fire</span>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Space: Dash</span>
                        <span className="px-2 py-1 rounded-md bg-white/5 border border-white/10">Q: Bomb</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-4 [@media(max-height:500px)]:mt-0 text-left rounded-xl bg-black/30 border border-white/5 p-3">
                  <h3 className="flex items-center justify-between font-bold text-amber-400 text-xs sm:text-sm">
                    <span className="flex items-center gap-1.5">
                      <Trophy size={15} /> Top players
                    </span>
                    <span className="flex items-center gap-2 font-normal text-[11px]">
                      {best > 0 && <span className="text-cyan-300 font-semibold tabular-nums">Best: {best}</span>}
                      {cloudOk === false && <span className="text-white/40">offline</span>}
                    </span>
                  </h3>
                  <div className="mt-2 space-y-1 max-h-36 sm:max-h-52 overflow-y-auto pr-0.5">
                    {leaders.length === 0 && <p className="text-xs text-white/40">No scores yet — be the first!</p>}
                    {leaders.map((l, i) => (
                      <div key={l.id} className="flex items-center gap-2 text-xs sm:text-sm bg-white/5 rounded-lg px-2.5 py-1.5">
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
          </div>
        )}

        {/* game over */}
        {phase === 'gameover' && (
          <div className="absolute inset-0 z-30 flex flex-col items-center overflow-y-auto bg-black/85 backdrop-blur-sm p-4">
            <div className="my-auto w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-900/90 p-5 sm:p-6 text-center shadow-2xl">
              <h2 className="font-black text-3xl text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.6)]">GAME OVER</h2>
              <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div className="rounded-xl bg-white/5 border border-white/5 p-3">
                  <div className="text-white/50 text-[10px] sm:text-[11px]">SCORE</div>
                  <div className="font-black text-cyan-400 text-lg sm:text-xl tabular-nums">{hud.score}</div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/5 p-3">
                  <div className="text-white/50 text-[10px] sm:text-[11px]">WAVE</div>
                  <div className="font-black text-white text-lg sm:text-xl tabular-nums">{hud.wave}</div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/5 p-3">
                  <div className="text-white/50 text-[10px] sm:text-[11px]">BEST COMBO</div>
                  <div className="font-black text-amber-400 text-lg sm:text-xl tabular-nums">{stateRef.current.bestCombo}</div>
                </div>
              </div>
              {hud.score >= best && hud.score > 0 && <p className="mt-3 text-amber-400 font-bold text-sm animate-pulse">New personal best!</p>}
              <button
                onClick={start}
                className="mt-5 w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black text-lg px-8 py-3 inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <RotateCcw size={18} /> PLAY AGAIN
              </button>
              <button
                onClick={() => setPhase('menu')}
                className="mt-3 w-full min-h-[40px] text-white/60 hover:text-white text-sm underline"
              >
                Back to menu
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dedicated portrait touch control deck below arena so thumbs never cover gameplay */}
      {showTouchControls && isPortraitTouch && (
        <div className="shrink-0 w-full bg-zinc-950 border-t border-white/10 pt-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] flex items-center justify-between gap-2">
          {moveStick}
          {actionButtons}
          {aimStick}
        </div>
      )}
    </div>
  );
}
