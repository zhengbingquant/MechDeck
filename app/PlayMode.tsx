/* oxlint-disable react/react-compiler -- Input and simulation refs are intentionally mutable between animation frames. */
/* oxlint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- The named game application surface intentionally owns continuous keyboard and pointer flight input. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Crosshair,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  HelpCircle,
  X,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import GameScene, { snapshot, type GameSnapshot } from './GameScene';
import {
  createGameState,
  idleInput,
  PointerActions,
  setForm,
  type GameState,
} from './gameSimulation';
import type { ThemeChoice } from './useTheme';
import './game.css';

const allowedKeys = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyX',
  'KeyV',
  'KeyB',
  'Digit1',
  'Digit2',
  'Digit3',
  'KeyT',
  'KeyP',
  'Escape',
]);
const themes = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function Stick({
  label,
  onMove,
  resetKey,
}: {
  label: string;
  onMove: (x: number, y: number) => void;
  resetKey: number;
}) {
  const id = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const update = (e: ReactPointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - rect.left - rect.width / 2) / (rect.width * 0.34),
      y = (e.clientY - rect.top - rect.height / 2) / (rect.height * 0.34);
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    setKnob({ x, y });
    onMove(x, y);
  };
  const release = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerId !== id.current) return;
    id.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };
  useEffect(() => {
    id.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  }, [resetKey, onMove]);
  return (
    <div className="game-stick-area">
      <fieldset
        className="game-stick"
        aria-label={`${label} touch joystick`}
        onPointerDown={(e) => {
          if (id.current !== null) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          id.current = e.pointerId;
          update(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerId === id.current) update(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <span className="stick-cross" />
        <span
          className="stick-knob"
          style={{ transform: `translate(${knob.x * 30}px, ${knob.y * 30}px)` }}
        />
      </fieldset>
      <span>{label}</span>
    </div>
  );
}

export default function PlayMode({
  onExit,
  dark,
  theme,
  onTheme,
}: {
  onExit: () => void;
  dark: boolean;
  theme: ThemeChoice;
  onTheme: (theme: ThemeChoice) => void;
}) {
  const initial = useMemo(createGameState, []);
  const simulation = useRef<GameState>(initial);
  const [hud, setHud] = useState<GameSnapshot>(() =>
    snapshot(simulation.current),
  );
  const [help, setHelp] = useState(false),
    [resetKey, setResetKey] = useState(0),
    [sound, setSound] = useState(false);
  const canvasElement = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null),
    audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(false),
    lastSound = useRef({ score: 0, health: 100, shot: 0 });
  const input = useMemo(
    () => ({
      keys: new Set<string>(),
      pointers: new PointerActions(),
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      mouse: { x: 0, y: 0 },
      drag: new Map<number, { x: number; y: number }>(),
    }),
    [],
  );
  const clear = useCallback(() => {
    input.keys.clear();
    input.pointers.clear();
    input.move.x =
      input.move.y =
      input.look.x =
      input.look.y =
      input.mouse.x =
      input.mouse.y =
        0;
    input.drag.clear();
    setResetKey((k) => k + 1);
  }, [input]);
  const pause = useCallback(() => {
    const s = simulation.current;
    if (s.phase === 'running') s.phase = 'paused';
    else if (s.phase === 'paused') {
      s.phase = 'running';
      setHelp(false);
    }
    clear();
    setHud(snapshot(s));
  }, [clear]);
  const restart = () => {
    simulation.current = createGameState();
    clear();
    setHelp(false);
    lastSound.current = { score: 0, health: 100, shot: 0 };
    setHud(snapshot(simulation.current));
  };
  const transform = (value: number) => {
    setForm(simulation.current, value);
    setHud(snapshot(simulation.current));
    canvasElement.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      const element = e.target as HTMLElement;
      if (
        e.code === 'KeyP' &&
        !element?.matches('input, select, textarea, [contenteditable=true]')
      ) {
        e.preventDefault();
        if (!e.repeat) pause();
        return;
      }
      if (
        element?.matches('input, select, textarea, [contenteditable=true]') ||
        element?.closest('[role=listbox], [role=dialog]')
      )
        return;
      if (!allowedKeys.has(e.code)) return;
      if (
        (e.code === 'Space' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown') &&
        element?.closest('button, [role=combobox]')
      )
        return;
      e.preventDefault();
      if (['KeyP', 'Escape'].includes(e.code)) {
        if (!e.repeat) pause();
        return;
      }
      if (e.code.startsWith('Digit') || e.code === 'KeyT') {
        if (!e.repeat) {
          const s = simulation.current;
          setForm(
            s,
            e.code === 'KeyT'
              ? (s.targetForm + 0.5) % 1.5
              : (Number(e.code.at(-1)) - 1) / 2,
          );
        }
        return;
      }
      if (simulation.current.phase === 'running') input.keys.add(e.code);
    };
    const keyup = (e: KeyboardEvent) => {
      input.keys.delete(e.code);
    };
    const inactive = () => {
      clear();
      if (simulation.current.phase === 'running') {
        simulation.current.phase = 'paused';
        setHud(snapshot(simulation.current));
      }
    };
    const visibility = () => {
      if (document.hidden) inactive();
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', inactive);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', inactive);
      document.removeEventListener('visibilitychange', visibility);
      input.keys.clear();
      input.pointers.clear();
      input.drag.clear();
    };
  }, [input, pause, clear]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  const readInput = useCallback(
    (dt: number) => {
      const state = idleInput(),
        key = (code: string) => (input.keys.has(code) ? 1 : 0),
        held = (name: string) => input.pointers.has(name);
      state.forward = Math.max(
        -1,
        Math.min(1, key('KeyW') - key('KeyS') - input.move.y),
      );
      state.turn = Math.max(
        -1,
        Math.min(
          1,
          key('KeyD') +
            key('ArrowRight') -
            key('KeyA') -
            key('ArrowLeft') +
            input.move.x,
        ),
      );
      state.strafe = key('KeyE') - key('KeyQ');
      state.lift = Math.max(
        -1,
        Math.min(
          1,
          key('KeyR') +
            key('ArrowUp') -
            key('KeyF') -
            key('ArrowDown') +
            Number(held('up')) -
            Number(held('down')),
        ),
      );
      state.lookX = input.mouse.x + input.look.x * dt * 1.5;
      state.lookY = input.mouse.y + input.look.y * dt;
      input.mouse.x = input.mouse.y = 0;
      state.fire = Boolean(key('Space')) || held('fire');
      state.missile = Boolean(key('KeyX')) || held('missile');
      state.melee = Boolean(key('KeyV')) || held('melee');
      state.brake = Boolean(key('KeyB')) || held('brake');
      state.boost =
        Boolean(key('ShiftLeft') || key('ShiftRight')) || held('boost');
      return state;
    },
    [input],
  );
  const moveStick = useCallback(
    (x: number, y: number) => {
      input.move = { x, y };
    },
    [input],
  );
  const lookStick = useCallback(
    (x: number, y: number) => {
      input.look = { x, y };
    },
    [input],
  );
  const beep = (
    frequency: number,
    duration: number,
    type: OscillatorType = 'triangle',
  ) => {
    const ctx = audio.current;
    if (!soundRef.current || !ctx || ctx.state !== 'running') return;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(45, frequency / 3),
      ctx.currentTime + duration,
    );
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + duration);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  };
  const report = (value: GameSnapshot) => {
    const state = simulation.current;
    if (value.score > lastSound.current.score) beep(280, 0.16, 'sawtooth');
    else if (value.health < lastSound.current.health) beep(90, 0.2, 'sawtooth');
    else if (
      state.muzzleFlash > 0 &&
      state.time - lastSound.current.shot > 0.14
    ) {
      beep(680, 0.05);
      lastSound.current.shot = state.time;
    }
    lastSound.current.score = value.score;
    lastSound.current.health = value.health;
    setHud(value);
  };
  const toggleSound = async () => {
    try {
      if (!audio.current) audio.current = new AudioContext();
      await audio.current.resume();
      soundRef.current = !soundRef.current;
      setSound(soundRef.current);
    } catch {
      soundRef.current = false;
      setSound(false);
    }
  };
  const pressProps = (action: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (simulation.current.phase !== 'running') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      input.pointers.press(e.pointerId, action);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) =>
      input.pointers.release(e.pointerId),
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) =>
      input.pointers.release(e.pointerId),
    onLostPointerCapture: (e: ReactPointerEvent<HTMLButtonElement>) =>
      input.pointers.release(e.pointerId),
    onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        input.pointers.press(-1, action);
      }
    },
    onKeyUp: () => input.pointers.release(-1),
    onBlur: () => input.pointers.release(-1),
  });
  const releaseDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    input.drag.delete(e.pointerId);
    input.pointers.release(e.pointerId);
  };
  const formName =
    hud.form < 0.25 ? 'Fighter' : hud.form < 0.75 ? 'GERWALK' : 'Battroid';
  const transforming = Math.abs(hud.form - hud.targetForm) > 0.001;
  return (
    <div ref={shell} className={`game-shell ${dark ? 'game-dark' : ''}`}>
      <header className="game-header">
        <button
          onClick={() => {
            clear();
            onExit();
          }}
          className="game-exit"
        >
          <ArrowLeft size={17} />
          <span>Explorer</span>
        </button>
        <div className="game-title">
          <strong>
            VF-1J <span>/ SORTIE</span>
          </strong>
          <small>TRAINING RANGE · WAVE {hud.wave} / 3</small>
        </div>
        <div className="game-header-actions">
          <Select
            items={themes}
            value={theme}
            onValueChange={(v) => {
              if (v) onTheme(v as ThemeChoice);
            }}
          >
            <SelectTrigger className="game-theme" aria-label="Game color theme">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {themes.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            aria-label={sound ? 'Mute game audio' : 'Enable game audio'}
            onClick={() => void toggleSound()}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button
            aria-label="Game controls"
            onClick={() => {
              if (simulation.current.phase === 'running') pause();
              setHelp(true);
            }}
          >
            <HelpCircle size={18} />
          </button>
          <button
            aria-label="Fullscreen game"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void shell.current?.requestFullscreen?.().catch(() => {});
            }}
          >
            <Maximize size={18} />
          </button>
          <button
            aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
            onClick={pause}
          >
            {hud.phase === 'paused' ? <Play size={18} /> : <Pause size={18} />}
          </button>
        </div>
      </header>
      <main className="game-arena">
        <div
          className="game-canvas"
          ref={canvasElement}
          tabIndex={0}
          role="application"
          aria-label="Flight controls. W/S throttle or walk, A/D bank or turn, R/F pitch or jets, B airbrake, Space fire, P pause."
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (simulation.current.phase !== 'running') return;
            e.currentTarget.setPointerCapture(e.pointerId);
            input.drag.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (e.pointerType === 'mouse' && e.button === 0)
              input.pointers.press(e.pointerId, 'fire');
            e.currentTarget.focus({ preventScroll: true });
          }}
          onPointerMove={(e) => {
            const old = input.drag.get(e.pointerId);
            if (old) {
              input.mouse.x += (e.clientX - old.x) * 0.0035;
              input.mouse.y += (e.clientY - old.y) * 0.0035;
              input.drag.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
          }}
          onPointerUp={releaseDrag}
          onPointerCancel={releaseDrag}
          onLostPointerCapture={releaseDrag}
        >
          <GameScene
            simulation={simulation}
            readInput={readInput}
            onSnapshot={report}
            dark={dark}
          />
        </div>
        <div className={`combat-hud ${hud.damaged ? 'damage-flash' : ''}`}>
          <div className="pilot-status">
            <div>
              <span>ARMOR</span>
              <strong>{Math.ceil(hud.health)}%</strong>
            </div>
            <meter
              min={0}
              max={100}
              value={hud.health}
              aria-label="Armor integrity"
            />
            <div>
              <span>BOOST</span>
              <strong>{Math.round(hud.energy)}%</strong>
            </div>
            <meter
              min={0}
              max={100}
              value={hud.energy}
              aria-label="Boost energy"
              className="boost-meter"
            />
          </div>
          <div className="sortie-status">
            <strong>{String(hud.score).padStart(5, '0')}</strong>
            <span>{hud.kills} / 18 TARGETS</span>
            <small>{hud.remaining} contacts remaining</small>
          </div>
          <div
            className={`aim-reticle ${hud.locked ? 'locked' : ''} ${hud.hit ? 'hit' : ''}`}
            style={{ left: `${hud.aimX}%`, top: `${hud.aimY}%` }}
          >
            <span />
            <Crosshair size={32} strokeWidth={1} />
            <small>{hud.hit ? 'HIT' : hud.locked ? 'LOCK' : 'AIM'}</small>
          </div>
          <div className="flight-readouts">
            <span>
              <strong>{Math.round(hud.speed * 3.6)}</strong> KM/H
            </span>
            <span>
              <strong>{Math.round(hud.altitude)}</strong> M AGL
            </span>
          </div>
          <div className="physics-readouts" aria-label="Flight telemetry">
            <span>{Math.round(hud.throttle * 100)}% THR</span>
            <span>M {hud.mach.toFixed(2)}</span>
            <span>{hud.gLoad.toFixed(1)} G</span>
            <span>
              {hud.form > 0.94 || hud.speed < 5
                ? 'α —'
                : `α ${Math.round((hud.alpha * 180) / Math.PI)}°`}
            </span>
            <span>
              {hud.verticalSpeed >= 0 ? '+' : ''}
              {hud.verticalSpeed.toFixed(1)} M/S
            </span>
            <span>{hud.assist ? 'ASSIST ON' : 'ASSIST OFF'}</span>
          </div>
          {hud.stalled && (
            <output className="stall-alert" aria-live="polite">
              STALL · LOWER NOSE / ADD THRUST
            </output>
          )}
          <div className="contact-radar" aria-label="Nearby target radar">
            <svg
              viewBox="0 0 100 100"
              aria-label="Contacts relative to your heading"
            >
              <circle cx="50" cy="50" r="45" />
              <circle cx="50" cy="50" r="23" />
              <path d="M50 5V95M5 50H95" />
              {hud.contacts.map((t) => (
                <rect
                  key={t.id}
                  x={t.x - 2.2}
                  y={t.y - 2.2}
                  width="4.4"
                  height="4.4"
                  fill={t.ground ? '#ffd590' : '#ff8c70'}
                  stroke="none"
                />
              ))}
              <path
                d="M50 44L46 54L50 52L54 54Z"
                fill="#b2ffe7"
                stroke="none"
              />
            </svg>
            <span>CONTACTS</span>
          </div>
          {hud.boundary && (
            <div className="game-banner warning">
              TARGETS BEHIND · TURN TOWARD CONTACTS
            </div>
          )}
          {!hud.boundary && hud.clearing && (
            <div className="game-banner">
              {hud.wave === 3 ? 'RANGE CLEAR' : 'WAVE CLEAR · REARMING'}
            </div>
          )}
          {!hud.boundary && !hud.clearing && transforming && (
            <div className="game-banner">
              TRANSFORMING · {Math.round(hud.form * 100)}%
            </div>
          )}
          <div className="desktop-controls-hint">
            W/S throttle / walk · A/D bank / turn · R/F pitch / jets · B brake ·
            Space fire · X missile · V strike · Shift boost · P pause
          </div>
        </div>
        <div className="touch-flight-controls">
          <Stick label="MOVE / TURN" onMove={moveStick} resetKey={resetKey} />
          <div className="altitude-buttons">
            <button aria-label="Ascend or jump jets" {...pressProps('up')}>
              <ArrowUp size={21} />
            </button>
            <button aria-label="Descend" {...pressProps('down')}>
              <ArrowDown size={21} />
            </button>
          </div>
          <Stick label="AIM" onMove={lookStick} resetKey={resetKey} />
        </div>
        <Dialog
          open={hud.phase !== 'running' || help}
          onOpenChange={(open) => {
            if (!open && hud.phase === 'paused') {
              setHelp(false);
              pause();
            }
          }}
          disablePointerDismissal
        >
          <DialogPortal container={shell.current}>
            <DialogOverlay className="game-overlay-backdrop" />
            <DialogPrimitive.Popup
              className="game-dialog game-pause-dialog"
              finalFocus={canvasElement}
            >
              <small>VF-1J / TRAINING SORTIE</small>
              <DialogTitle className="game-dialog-title">
                {help
                  ? 'Flight controls'
                  : hud.phase === 'paused'
                    ? 'Sortie paused'
                    : hud.phase === 'complete'
                      ? 'Range secured.'
                      : 'Airframe disabled.'}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Pause menu, flight controls, and sortie result.
              </DialogDescription>
              {help ? (
                <>
                  <div className="control-reference">
                    <p>
                      <b>W / S</b> Increase / decrease throttle; walk forward /
                      reverse when deployed
                    </p>
                    <p>
                      <b>A / D</b> Bank / ground turn · <b>Q / E</b> Rudder /
                      strafe
                    </p>
                    <p>
                      <b>R / F</b> Pitch up / down; hover altitude or Battroid
                      jump jets
                    </p>
                    <p>
                      <b>Drag</b> Aim · Left mouse / Space fires
                    </p>
                    <p>
                      <b>1 / 2 / 3</b> Fighter / GERWALK / Battroid
                    </p>
                    <p>
                      <b>Shift</b> Boost or sprint · <b>X</b> Missile · <b>V</b>{' '}
                      Strike
                    </p>
                  </div>
                  <button
                    className="flight-assist-button"
                    aria-pressed={hud.assist}
                    onClick={() => {
                      simulation.current.flightAssist =
                        !simulation.current.flightAssist;
                      setHud(snapshot(simulation.current));
                    }}
                  >
                    Flight assistance: {hud.assist ? 'On' : 'Off'}
                  </button>
                  <p>
                    <b>B / BRAKE</b> Hold to extend the dorsal airbrake. Drag
                    increases gradually; momentum is retained.
                  </p>
                  <p>
                    Assistance trims pitch and returns the wings toward level
                    through the control surfaces. Throttle stays where you set
                    it. Physics uses estimated VF-1 coefficients; it is not a
                    validated flight model.
                  </p>
                  <p>
                    Touch: use the left stick to move and turn, the right stick
                    to aim, and hold the action buttons. Fighter keeps momentum
                    through turns and transformations. Banking needs airspeed;
                    reduce angle of attack to recover a stall. Green diamonds
                    mark targets inside your lock cone. Strikes reach nearby
                    targets in Battroid.
                  </p>
                </>
              ) : (
                <p>
                  {hud.phase === 'paused'
                    ? 'Your position and transformation are held. Clear three waves of air drones and ground sentries.'
                    : `${hud.kills} targets destroyed · ${hud.score.toLocaleString()} points`}
                </p>
              )}
              <div className="dialog-actions">
                {hud.phase === 'paused' && (
                  <button
                    className="primary"
                    onClick={() => {
                      setHelp(false);
                      pause();
                    }}
                  >
                    <Play size={18} />
                    Resume sortie
                  </button>
                )}
                {hud.phase !== 'paused' && (
                  <button className="primary" onClick={restart}>
                    <RotateCcw size={18} />
                    Fly again
                  </button>
                )}
                <button
                  onClick={() => {
                    clear();
                    onExit();
                  }}
                >
                  <ArrowLeft size={17} />
                  Explorer
                </button>
              </div>
              {help && (
                <button
                  className="dialog-close"
                  aria-label="Close controls"
                  onClick={() => setHelp(false)}
                >
                  <X size={18} />
                </button>
              )}
            </DialogPrimitive.Popup>
          </DialogPortal>
        </Dialog>
      </main>
      <footer className="game-dock">
        <div className="game-mode-buttons" aria-label="Combat transformation">
          {['Fighter', 'GERWALK', 'Battroid'].map((name, i) => (
            <button
              key={name}
              className={hud.targetForm === i / 2 ? 'active' : ''}
              onClick={() => transform(i / 2)}
              disabled={hud.phase !== 'running'}
            >
              <kbd>{i + 1}</kbd>
              {name}
            </button>
          ))}
        </div>
        <div className="game-action-buttons">
          <button className="brake-action" {...pressProps('brake')}>
            <span>BRAKE</span>
            <small>B</small>
          </button>
          <button className="boost-action" {...pressProps('boost')}>
            <span>BOOST</span>
            <small>SHIFT</small>
          </button>
          <button
            className="strike-action"
            aria-disabled={!hud.strikeReady || hud.phase !== 'running'}
            {...pressProps('melee')}
          >
            <span>STRIKE</span>
            <small>V</small>
          </button>
          <button className="missile-action" {...pressProps('missile')}>
            <span>{hud.missileReady ? 'MISSILE' : 'RELOAD'}</span>
            <small>X</small>
          </button>
          <button className="fire-action" {...pressProps('fire')}>
            <Crosshair size={19} />
            <span>FIRE</span>
            <small>SPACE</small>
          </button>
        </div>
        <div className="game-form-note">
          <span className="status-dot" />
          {transforming ? 'TRANSFORMING' : formName.toUpperCase()}
          <span>
            {formName === 'Fighter'
              ? 'AIR COMBAT'
              : formName === 'GERWALK'
                ? 'HOVER COMBAT'
                : 'GROUND COMBAT'}
          </span>
        </div>
      </footer>
    </div>
  );
}
