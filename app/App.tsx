import {
  Component,
  Suspense,
  lazy,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Box,
  Crosshair,
  Focus,
  Info,
  Layers3,
  MoveUpRight,
  Plane,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  X,
  ZoomIn,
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
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import type { ViewCommand } from './Scene';
import { createMecha, SYSTEMS, type SystemId, type PartInfo } from './mecha';
const Scene = lazy(() => import('./Scene'));

const MODES = [
  {
    name: 'Fighter',
    label: 'AERODYNAMIC',
    value: 0,
    icon: Plane,
    description:
      'Swept-wing flight configuration. Limbs stowed; twin engine nacelles aligned for forward thrust.',
  },
  {
    name: 'GERWALK',
    label: 'TRANSITIONAL',
    value: 0.5,
    icon: ArrowDownToLine,
    description:
      'Lift-assisted ground configuration. Legs deploy forward, arms unfold, and the wings stay extended.',
  },
  {
    name: 'Battroid',
    label: 'BIPEDAL',
    value: 1,
    icon: Box,
    description:
      'Ground-combat configuration. Wings fold into the backpack, the torso pivots upright, and the sensor head rises.',
  },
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
  const rig = useMemo(() => createMecha(), []);
  const [progress, setProgress] = useState(0),
    [actual, setActual] = useState(0);
  const [anatomy, setAnatomy] = useState(false),
    [opacity, setOpacity] = useState(18);
  const [systems, setSystems] = useState<Set<SystemId>>(
    () => new Set(SYSTEMS.map((s) => s.id)),
  );
  const [selected, setSelected] = useState<string | null>(null),
    [mobilePanel, setMobilePanel] = useState<'systems' | 'inspect' | null>(
      null,
    );
  const [about, setAbout] = useState(false);
  const [command, setCommand] = useState<ViewCommand>({ id: 0, type: 'reset' });
  const part = rig.parts.find((p) => p.id === selected);
  const mode = actual < 25 ? MODES[0] : actual < 75 ? MODES[1] : MODES[2];
  const transitioning = Math.abs(actual - progress * 100) > 1;
  function view(type: ViewCommand['type'], id?: string) {
    setCommand((c) => ({ id: c.id + 1, type, part: id }));
  }
  function select(id: string, focus = false) {
    const item = rig.parts.find((p) => p.id === id);
    if (!item) return;
    setSelected(id);
    if (item.system !== 'armor') {
      setAnatomy(true);
      setSystems((old) => new Set([...old, item.system as SystemId]));
    }
    if (focus) view('focus', id);
    if (window.matchMedia('(max-width: 800px)').matches)
      setMobilePanel('inspect');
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
  function changeMode(value: number) {
    setProgress(value);
    view('reset');
  }
  const partDetail = (item?: PartInfo) => (
    <div className="part-detail">
      {item ? (
        <>
          <div className="part-category">
            <span className="red-dot" />
            {item.system === 'armor'
              ? 'EXTERNAL ASSEMBLY'
              : SYSTEMS.find((s) => s.id === item.system)?.code +
                ' / INTERNAL SYSTEM'}
          </div>
          <h3>{item.name}</h3>
          <p>{item.description}</p>
          <dl>
            <div>
              <dt>Location</dt>
              <dd>{item.location}</dd>
            </div>
            <div>
              <dt>Construction</dt>
              <dd>{item.material}</dd>
            </div>
          </dl>
          <button
            className="outline-button full"
            onClick={() => view('focus', item.id)}
          >
            <Focus size={16} /> Focus on component <ArrowUpRight size={15} />
          </button>
          <button className="clear-selection" onClick={() => setSelected(null)}>
            Clear selection
          </button>
        </>
      ) : (
        <>
          <div className="inspection-glyph">
            <Crosshair size={29} strokeWidth={1.2} />
          </div>
          <h3>Every part has a purpose.</h3>
          <p>
            Select a component on the model to explore its construction and role
            in the transformation.
          </p>
          <span className="small-hint">
            <MoveUpRight size={14} /> Click or tap a part to inspect
          </span>
        </>
      )}
    </div>
  );
  const systemsPanel = (
    <div className="systems-content">
      <div className="section-heading">
        <span>INTERNAL SYSTEMS</span>
        <span className="count-tag">{systems.size} / 8</span>
      </div>
      <div className="systems-list">
        {SYSTEMS.map((s) => (
          <label className="system-row" key={s.id}>
            <Checkbox
              checked={systems.has(s.id)}
              onCheckedChange={(v) => toggleSystem(s.id, Boolean(v))}
              aria-label={s.name}
            />
            <span className="system-color" style={{ background: s.color }} />
            <span>{s.name}</span>
          </label>
        ))}
      </div>
      <div className="system-actions">
        <button
          onClick={() => {
            setSystems(new Set(SYSTEMS.map((s) => s.id)));
            setAnatomy(true);
          }}
        >
          Show all
        </button>
        <span>·</span>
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
          <label id="opacity-label">Armor opacity</label>
          <span>{opacity}%</span>
        </div>
        <Slider
          aria-labelledby="opacity-label"
          value={[opacity]}
          min={5}
          max={50}
          step={1}
          onValueChange={(v) => setOpacity(Array.isArray(v) ? v[0] : v)}
        />
        <p>Lower opacity reveals more of the internal frame.</p>
      </div>
    </div>
  );
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="./" aria-label="Variable Works home">
          <span className="brand-icon">
            V<span>/</span>
          </span>
          <span>
            VARIABLE<span className="wordmark-light"> / WORKS</span>
          </span>
        </a>
        <div className="project-label">
          INTERACTIVE TECHNICAL ARCHIVE <span>—</span> 001
        </div>
        <button className="about-button" onClick={() => setAbout(true)}>
          <Info size={16} />
          <span>Field notes</span>
        </button>
      </header>
      <main className="workspace">
        <div className="main-column">
          <section className="craft-heading">
            <div>
              <div className="eyebrow">
                <span className="red-line" /> VARIABLE FIGHTER / ANATOMY
                EXPLORER
              </div>
              <h1>
                VF-1J<span className="model-caption">MACROSS</span>
              </h1>
              <p>One airframe. Three configurations.</p>
            </div>
            <div className="craft-badge">
              <span className="status-dot" /> MODEL READY
              <span className="badge-sub">ORIGINAL PROCEDURAL DESIGN</span>
            </div>
          </section>
          <section className="viewer" aria-label="Mecha model viewer">
            <div className="viewer-topline">
              <div className="viewport-label">
                <span className="status-dot" />
                {anatomy ? 'ANATOMY VIEW' : 'EXTERIOR VIEW'}
                <span className="view-separator">/</span>
                <span className="view-mode">{mode.name.toUpperCase()}</span>
              </div>
              <div className="view-tools">
                <button
                  title="Front view"
                  aria-label="Front view"
                  onClick={() => view('front')}
                >
                  <Focus size={17} />
                </button>
                <button
                  title="Top view"
                  aria-label="Top view"
                  onClick={() => view('top')}
                >
                  <Layers3 size={17} />
                </button>
                <button
                  title="Reset camera"
                  aria-label="Reset camera"
                  onClick={() => view('reset')}
                >
                  <RotateCcw size={17} />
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
            <div className="viewer-caption">
              <span>
                VF-1J <span className="caption-divider">/</span>{' '}
                {anatomy ? 'SYSTEMS CUTAWAY' : 'AIRFRAME STUDY'}
              </span>
              <span className="model-number">01 — 03</span>
            </div>
            <div className="orbit-hint">
              <span>
                <RotateCcw size={13} /> Drag to orbit
              </span>
              <span>
                <ZoomIn size={13} /> Scroll / pinch to zoom
              </span>
            </div>
          </section>
          <section
            className="transformation-panel"
            aria-label="Transformation controls"
          >
            <div className="transform-header">
              <span className="section-heading">CONFIGURATION</span>
              <span
                className={`transform-status ${transitioning ? 'active' : ''}`}
              >
                <span className="status-dot" />
                {transitioning ? 'TRANSFORMING' : 'CONFIGURATION LOCKED'}
              </span>
            </div>
            <div className="mode-buttons">
              {MODES.map((m, i) => (
                <button
                  key={m.name}
                  className={`mode-button ${progress === m.value ? 'selected' : ''}`}
                  onClick={() => changeMode(m.value)}
                  aria-pressed={progress === m.value}
                >
                  <m.icon size={23} strokeWidth={1.5} />
                  <span>
                    <strong>{m.name}</strong>
                    <small>{m.label}</small>
                  </span>
                  <span className="mode-index">0{i + 1}</span>
                </button>
              ))}
            </div>
            <div className="transform-track">
              <Slider
                aria-label="Transformation progress"
                value={[progress * 100]}
                min={0}
                max={100}
                step={1}
                onValueChange={(v) =>
                  setProgress((Array.isArray(v) ? v[0] : v) / 100)
                }
              />
              <span className="track-value">
                {actual.toString().padStart(3, '0')}
                <span>%</span>
              </span>
            </div>
            <div className="mobile-anatomy">
              <label htmlFor="mobile-cutaway">
                <Layers3 size={17} />
                Anatomy view
              </label>
              <Switch
                id="mobile-cutaway"
                checked={anatomy}
                onCheckedChange={setAnatomy}
              />
              <button
                className={mobilePanel === 'systems' ? 'active' : ''}
                onClick={() =>
                  setMobilePanel(mobilePanel === 'systems' ? null : 'systems')
                }
              >
                <SlidersHorizontal size={16} /> Systems
              </button>
              <button
                aria-label="Inspect selected part"
                className={mobilePanel === 'inspect' ? 'active' : ''}
                onClick={() =>
                  setMobilePanel(mobilePanel === 'inspect' ? null : 'inspect')
                }
              >
                <Crosshair size={18} />
              </button>
            </div>
          </section>
        </div>
        <aside className="sidebar" aria-label="Model controls and inspection">
          <div className="explore-heading">
            <h2>Explore the airframe</h2>
            <span>{rig.parts.length} COMPONENTS</span>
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
                placeholder="Find a component…"
                showTrigger={false}
                showClear
                className="component-search"
              />
              <ComboboxContent className="search-results">
                <ComboboxEmpty>No matching components.</ComboboxEmpty>
                <ComboboxList>
                  {(item: PartInfo) => (
                    <ComboboxItem key={item.id} value={item}>
                      <span className="search-result-text">
                        <strong>{item.name}</strong>
                        <small>
                          {item.system === 'armor'
                            ? 'Exterior armor'
                            : SYSTEMS.find((s) => s.id === item.system)?.name}
                        </small>
                      </span>
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <section className="anatomy-card">
            <div className="anatomy-heading">
              <span className="anatomy-icon">
                <Layers3 size={21} />
              </span>
              <div>
                <h3>Anatomy view</h3>
                <p>See beneath the armor.</p>
              </div>
              <Switch
                aria-label="Anatomy view"
                checked={anatomy}
                onCheckedChange={setAnatomy}
              />
            </div>
            {systemsPanel}
          </section>
          <section className="inspection-panel">
            <div className="section-heading">
              <span>COMPONENT INSPECTOR</span>
              <Crosshair size={15} />
            </div>
            {partDetail(part)}
          </section>
          <div className="sidebar-footer">
            <Shield size={15} />
            <span>
              One connected airframe.
              <br />
              Every configuration, the same parts.
            </span>
          </div>
        </aside>
        {mobilePanel && (
          <section
            className="mobile-detail-panel"
            aria-label={
              mobilePanel === 'systems'
                ? 'Internal systems'
                : 'Component inspector'
            }
          >
            <div className="mobile-detail-heading">
              <strong>
                {mobilePanel === 'systems'
                  ? 'Internal systems'
                  : 'Component inspector'}
              </strong>
              <button
                aria-label="Close panel"
                onClick={() => setMobilePanel(null)}
              >
                <X size={19} />
              </button>
            </div>
            {mobilePanel === 'systems' ? systemsPanel : partDetail(part)}
          </section>
        )}
      </main>
      <footer className="site-footer">
        <span>
          VARIABLE WORKS <span>/</span> VF-1J TECHNICAL ARCHIVE
        </span>
        <span>
          <span className="status-dot" /> REAL-TIME 3D{' '}
          <span className="footer-divider">·</span> REACT + THREE.JS
        </span>
      </footer>
      <Sheet open={about} onOpenChange={setAbout}>
        <SheetContent className="field-notes" side="right">
          <div className="eyebrow">ARCHIVE 001 / FIELD NOTES</div>
          <SheetTitle>One transforming airframe.</SheetTitle>
          <SheetDescription>
            This stylized procedural study explores the mechanics of a variable
            fighter. It is an original geometry concept, not an official or
            licensed replica.
          </SheetDescription>
          <div className="notes-body">
            {MODES.map((m) => (
              <div key={m.name}>
                <m.icon size={23} />
                <h3>{m.name}</h3>
                <p>{m.description}</p>
              </div>
            ))}
            <p className="notes-help">
              Use the mode buttons for a complete transition, or scrub the
              slider to study a joint halfway through. Turn on Anatomy view to
              reveal eight independently selectable systems. Search any
              component to bring it into focus.
            </p>
            <p className="notes-help">
              Designed as a stylized mechanical study. Dimensions and systems
              are illustrative, not engineering specifications.
            </p>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
