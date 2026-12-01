import {
  Component,
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Box,
  Crosshair,
  Focus,
  Gamepad2,
  Home,
  Info,
  Layers3,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  Pause,
  Plane,
  Play,
  Search,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from '@/components/ui/combobox';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import type { ViewCommand } from './Scene';
import { createMecha, SYSTEMS, type SystemId, type PartInfo } from './mecha';
import { useTheme, type ThemeChoice } from './useTheme';
import { transformationStage } from './playback';
import './game.css';
const Scene = lazy(() => import('./Scene'));
const PlayMode = lazy(() => import('./PlayMode'));
const MODES = [
  { name: 'Fighter', value: 0, icon: Plane },
  { name: 'GERWALK', value: 0.5, icon: ArrowDownToLine },
  { name: 'Battroid', value: 1, icon: Box },
];
const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
class ViewBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="canvas-fallback">
        <Box size={32} />
        <strong>The 3D viewer could not start.</strong>
        <p>Try reloading with hardware acceleration enabled.</p>
        <button onClick={() => window.location.reload()}>Reload viewer</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  const [playing, setPlaying] = useState(false);
  const rig = useMemo(() => createMecha(), []);
  const { choice, setChoice, dark } = useTheme();
  const [progress, setProgress] = useState(0),
    [actual, setActual] = useState(0);
  const [speed, setSpeed] = useState(1),
    [paused, setPaused] = useState(false);
  const [anatomy, setAnatomy] = useState(false),
    [opacity, setOpacity] = useState(16),
    [joints, setJoints] = useState(false);
  const [surfaceTest, setSurfaceTest] = useState(0);
  const [systems, setSystems] = useState<Set<SystemId>>(
    () => new Set(SYSTEMS.map((s) => s.id)),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<'systems' | 'inspect' | null>(null);
  const [about, setAbout] = useState(false),
    [immersive, setImmersive] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const [command, setCommand] = useState<ViewCommand>({ id: 0, type: 'reset' });
  const part = rig.parts.find((p) => p.id === selected);
  const moving = Math.abs(actual - progress) > 0.00001;
  const mode = actual < 0.25 ? MODES[0] : actual < 0.75 ? MODES[1] : MODES[2];
  const status = moving ? (paused ? 'PAUSED' : 'TRANSFORMING') : 'LOCKED';
  useEffect(() => {
    const change = () => {
      if (!document.fullscreenElement) setImmersive(false);
    };
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  function view(type: ViewCommand['type'], id?: string) {
    setCommand((c) => ({ id: c.id + 1, type, part: id }));
  }
  function changeMode(value: number) {
    setProgress(value);
    setPaused(false);
  }
  async function fullscreen() {
    if (immersive) {
      setImmersive(false);
      if (document.fullscreenElement) await document.exitFullscreen();
      return;
    }
    setImmersive(true);
    try {
      if (shell.current?.requestFullscreen)
        await shell.current.requestFullscreen();
    } catch {
      /* Immersive layout also works where native fullscreen is unavailable. */
    }
  }
  function select(id: string, focus = false) {
    const item = rig.parts.find((p) => p.id === id);
    if (!item) return;
    setSelected(id);
    setPanel('inspect');
    if (item.system !== 'armor') {
      setAnatomy(true);
      setSystems((old) => new Set([...old, item.system as SystemId]));
    }
    if (focus) view('focus', id);
  }
  function toggleSystem(id: SystemId, enabled: boolean) {
    setSystems((old) => {
      const next = new Set(old);
      if (enabled) next.add(id);
      else next.delete(id);
      return next;
    });
    if (enabled) setAnatomy(true);
    if (!enabled && part?.system === id) setSelected(null);
  }
  function toggleAnatomy(value: boolean) {
    setAnatomy(value);
    if (!value && part?.system !== 'armor') setSelected(null);
  }
  if (playing)
    return (
      <ViewBoundary>
        <Suspense
          fallback={
            <div className="app-shell canvas-fallback">
              Loading flight controls…
            </div>
          }
        >
          <PlayMode
            onExit={() => setPlaying(false)}
            dark={dark}
            theme={choice}
            onTheme={setChoice}
          />
        </Suspense>
      </ViewBoundary>
    );
  return (
    <div ref={shell} className={`app-shell ${immersive ? 'immersive' : ''}`}>
      <header className="topbar">
        <div className="wordmark">
          <span className="brand-icon">
            V<span>/</span>
          </span>
          <strong>
            VARIABLE<span> / WORKS</span>
          </strong>
        </div>
        <div className="part-search">
          <Search size={17} />
          <Combobox
            items={rig.parts}
            itemToStringLabel={(p) => p.name}
            value={part ?? null}
            onValueChange={(v) => {
              if (v) select(v.id, true);
              else setSelected(null);
            }}
          >
            <ComboboxInput
              aria-label="Search components"
              placeholder="Find a component..."
              showTrigger={false}
              showClear
              className="component-search"
            />
            <ComboboxContent className="search-results">
              <ComboboxEmpty>No matching components.</ComboboxEmpty>
              <ComboboxList>
                {(item: PartInfo) => (
                  <ComboboxItem key={item.id} value={item}>
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {item.system === 'armor'
                          ? 'Exterior assembly'
                          : SYSTEMS.find((s) => s.id === item.system)?.name}
                      </small>
                    </div>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <div className="header-actions">
          <button className="launch-game" onClick={() => setPlaying(true)}>
            <Gamepad2 size={18} />
            <span>Play</span>
          </button>
          <Select
            items={THEMES}
            value={choice}
            onValueChange={(v) => {
              if (v) setChoice(v as ThemeChoice);
            }}
          >
            <SelectTrigger aria-label="Color theme" className="theme-select">
              {choice === 'system' ? (
                <Monitor size={16} />
              ) : dark ? (
                <Moon size={16} />
              ) : (
                <Sun size={16} />
              )}
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {THEMES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            className="icon-button"
            aria-label="Field notes"
            title="Field notes"
            onClick={() => setAbout(true)}
          >
            <Info size={18} />
          </button>
        </div>
      </header>
      <main className={`workspace ${panel ? 'panel-open' : ''}`}>
        <div className="main-column">
          <section className="viewer" aria-label="Mecha model viewer">
            <div className="viewer-heading">
              <div>
                <div className="eyebrow">
                  VARIABLE FIGHTER / ANATOMY EXPLORER
                </div>
                <h1>
                  VF-1J <span>{mode.name.toUpperCase()}</span>
                </h1>
              </div>
              <div className="view-tools">
                <button
                  className={joints ? 'active' : ''}
                  aria-label="Show joint guides"
                  aria-pressed={joints}
                  title="Joint guides"
                  onClick={() => setJoints(!joints)}
                >
                  <Crosshair size={18} />
                </button>
                <button
                  aria-label={
                    immersive ? 'Exit fullscreen' : 'Fullscreen viewer'
                  }
                  title={immersive ? 'Exit fullscreen' : 'Fullscreen viewer'}
                  onClick={fullscreen}
                >
                  {immersive ? <Minimize size={18} /> : <Maximize size={18} />}
                </button>
              </div>
            </div>
            <div className="canvas-area">
              <ViewBoundary>
                <Suspense
                  fallback={
                    <div className="canvas-fallback">
                      Assembling the airframe...
                    </div>
                  }
                >
                  <Scene
                    rig={rig}
                    progress={progress}
                    speed={speed}
                    paused={paused}
                    dark={dark}
                    joints={joints}
                    surfaceTest={surfaceTest}
                    anatomy={anatomy}
                    systems={systems}
                    selected={selected}
                    opacity={opacity / 100}
                    command={command}
                    onSelect={select}
                    onProgress={setActual}
                  />
                </Suspense>
              </ViewBoundary>
            </div>
            <div className="viewer-legend">
              <span className="status-dot" />
              {anatomy ? 'SYSTEMS CUTAWAY' : 'EXTERIOR VIEW'}
              <span className="legend-separator">/</span>
              <span>{rig.parts.length} COMPONENTS</span>
            </div>
            <div className="orbit-hint">
              Drag to orbit <span>·</span> Scroll or pinch to zoom
            </div>
            <button
              className="cube-home icon-button"
              title="Home view / fit airframe"
              aria-label="Home view / fit airframe"
              onClick={() => view('reset')}
            >
              <Home size={17} />
            </button>
          </section>
          <section
            className="transformation-panel"
            aria-label="Transformation controls"
          >
            <div className="mode-row">
              <div className="mode-buttons">
                {MODES.map((m, i) => (
                  <button
                    key={m.name}
                    className={`mode-button ${progress === m.value ? 'selected' : ''}`}
                    onClick={() => changeMode(m.value)}
                    aria-pressed={progress === m.value}
                  >
                    <m.icon size={19} />
                    <strong>{m.name}</strong>
                    <small>0{i + 1}</small>
                  </button>
                ))}
              </div>
              <div className="display-options">
                <label htmlFor="anatomy-toggle">
                  <Layers3 size={17} />
                  <span>Anatomy</span>
                  <Switch
                    id="anatomy-toggle"
                    checked={anatomy}
                    onCheckedChange={toggleAnatomy}
                    aria-label="Anatomy view"
                  />
                </label>
                <button
                  className={panel === 'systems' ? 'active' : ''}
                  onClick={() =>
                    setPanel(panel === 'systems' ? null : 'systems')
                  }
                  aria-expanded={panel === 'systems'}
                >
                  <Settings2 size={17} />
                  <span>Systems</span>
                </button>
                <button
                  className={panel === 'inspect' ? 'active' : ''}
                  onClick={() =>
                    setPanel(panel === 'inspect' ? null : 'inspect')
                  }
                  aria-label="Component inspector"
                  aria-expanded={panel === 'inspect'}
                >
                  <Crosshair size={17} />
                  <span>Inspect</span>
                </button>
              </div>
            </div>
            <div className="playback-row">
              <button
                className="play-button"
                aria-label={
                  paused ? 'Resume transformation' : 'Pause transformation'
                }
                disabled={!moving}
                onClick={() => setPaused(!paused)}
              >
                {paused || !moving ? <Play size={17} /> : <Pause size={17} />}
              </button>
              <div className="timeline">
                <Slider
                  aria-label="Transformation progress"
                  value={[progress * 100]}
                  min={0}
                  max={100}
                  step={0.1}
                  onValueChange={(v) => {
                    setProgress((Array.isArray(v) ? v[0] : v) / 100);
                    setPaused(false);
                  }}
                />
                <div className="timeline-marks">
                  <span>FIGHTER</span>
                  <span>GERWALK</span>
                  <span>BATTROID</span>
                </div>
              </div>
              <output className="progress-readout">
                {Math.round(actual * 100)
                  .toString()
                  .padStart(3, '0')}
                <span>%</span>
              </output>
              <div className="speed-control">
                <div>
                  <span id="speed-label">Speed</span>
                  <output>{speed.toFixed(2).replace(/0$/, '')}×</output>
                </div>
                <Slider
                  aria-labelledby="speed-label"
                  value={[speed]}
                  min={0.1}
                  max={3}
                  step={0.05}
                  onValueChange={(v) => setSpeed(Array.isArray(v) ? v[0] : v)}
                />
              </div>
            </div>
            <div className="transform-caption">
              <span className={moving ? 'moving' : ''}>
                <span className="status-dot" />
                {status}
              </span>
              <span>
                {moving
                  ? transformationStage(actual)
                  : `${mode.name} configuration · Orbit freely, including during transformation`}
              </span>
            </div>
          </section>
        </div>
        <aside
          className="sidebar"
          hidden={!panel}
          aria-label="Model controls and inspection"
        >
          <div className="panel-heading">
            <h2>
              {panel === 'systems'
                ? 'Anatomy & mechanisms'
                : 'Component inspector'}
            </h2>
            <button
              className="icon-button"
              aria-label="Close side panel"
              onClick={() => setPanel(null)}
            >
              <X size={18} />
            </button>
          </div>
          {panel === 'systems' ? (
            <div className="systems-content">
              <div className="panel-toggle">
                <div>
                  <strong>Cutaway armor</strong>
                  <p>Reveal the systems inside.</p>
                </div>
                <Switch
                  checked={anatomy}
                  onCheckedChange={toggleAnatomy}
                  aria-label="Cutaway armor"
                />
              </div>
              <div className="panel-toggle">
                <div>
                  <strong>Joint guides</strong>
                  <p>Highlight hinge axes and pivot centers.</p>
                </div>
                <Switch
                  checked={joints}
                  onCheckedChange={setJoints}
                  aria-label="Joint guides"
                />
              </div>
              <div className="opacity-control">
                <div>
                  <span id="surface-test-label">Control surface check</span>
                  <output>{surfaceTest}%</output>
                </div>
                <Slider
                  aria-labelledby="surface-test-label"
                  value={[surfaceTest]}
                  min={-100}
                  max={100}
                  step={5}
                  onValueChange={(v) =>
                    setSurfaceTest(Array.isArray(v) ? v[0] : v)
                  }
                />
                <button onClick={() => setSurfaceTest(0)}>Neutral</button>
              </div>
              <p className="panel-note">
                Exercise flaps, ailerons, rudders, slats and airbrake. Surfaces
                center before the backpack folds.
              </p>
              <div className="section-heading">
                <span>INTERNAL SYSTEMS</span>
                <span>{systems.size} / 8</span>
              </div>
              {SYSTEMS.map((s) => (
                <label className="system-row" key={s.id}>
                  <Checkbox
                    checked={systems.has(s.id)}
                    onCheckedChange={(v) => toggleSystem(s.id, Boolean(v))}
                    aria-label={s.name}
                  />
                  <span
                    className="system-color"
                    style={{ background: s.color }}
                  />
                  <span>{s.name}</span>
                </label>
              ))}
              <div className="system-actions">
                <button
                  onClick={() => {
                    setSystems(new Set(SYSTEMS.map((s) => s.id)));
                    setAnatomy(true);
                  }}
                >
                  Show all
                </button>
                <button
                  onClick={() => {
                    setSystems(new Set());
                    if (part?.system !== 'armor') setSelected(null);
                  }}
                >
                  Hide all
                </button>
              </div>
              <div className="opacity-control">
                <div>
                  <span id="opacity-label">Armor opacity</span>
                  <output>{opacity}%</output>
                </div>
                <Slider
                  aria-labelledby="opacity-label"
                  value={[opacity]}
                  min={5}
                  max={50}
                  step={1}
                  onValueChange={(v) => setOpacity(Array.isArray(v) ? v[0] : v)}
                />
              </div>
              <p className="panel-note">
                Slow playback to 0.1× to inspect the clearance sequence. Joint
                guides remain available with the armor on.
              </p>
            </div>
          ) : (
            <div className="part-detail">
              {part ? (
                <>
                  <div className="eyebrow">
                    {part.system === 'armor'
                      ? 'EXTERNAL ASSEMBLY'
                      : 'INTERNAL SYSTEM'}
                  </div>
                  <h3>{part.name}</h3>
                  <p>{part.description}</p>
                  <dl>
                    <div>
                      <dt>Location</dt>
                      <dd>{part.location}</dd>
                    </div>
                    <div>
                      <dt>Construction</dt>
                      <dd>{part.material}</dd>
                    </div>
                  </dl>
                  <button
                    className="outline-button"
                    onClick={() => view('focus', part.id)}
                  >
                    <Focus size={16} /> Focus on component{' '}
                    <ArrowUpRight size={15} />
                  </button>
                  <button
                    className="clear-selection"
                    onClick={() => setSelected(null)}
                  >
                    Clear selection
                  </button>
                </>
              ) : (
                <>
                  <Crosshair size={36} strokeWidth={1} />
                  <h3>Inspect the airframe</h3>
                  <p>
                    Click any armor panel, joint, or internal component. Search
                    above to locate a part by name.
                  </p>
                </>
              )}
            </div>
          )}
        </aside>
      </main>
      <Sheet open={about} onOpenChange={setAbout}>
        <SheetContent className="field-notes">
          <div className="eyebrow">VF-1J / FIELD NOTES</div>
          <SheetTitle>Explore the transformation.</SheetTitle>
          <SheetDescription>
            A procedural mechanical study with one persistent airframe and
            visible articulated joints.
          </SheetDescription>
          <p>
            Choose Fighter, GERWALK, or Battroid, or scrub the transformation
            timeline. Adjust speed from 0.1× to 3× and pause at any point.
            Dragging the view always remains available.
          </p>
          <p>
            The view cube snaps to faces, edges, and corners. Home fits the
            entire transformation envelope. Mode changes preserve your camera.
          </p>
          <p>
            Anatomy reveals eight systems independently. Joint guides highlight
            pivot axes. Search a component to focus it and open its description.
          </p>
          <p>
            This procedural VF-1J study uses Bandai reference dimensions. The
            playable mode integrates aerodynamic forces, engine thrust and
            rotational inertia. Interior systems and aerodynamic coefficients
            remain estimates; this is not a certified replica or flight model.
          </p>
        </SheetContent>
      </Sheet>
    </div>
  );
}
