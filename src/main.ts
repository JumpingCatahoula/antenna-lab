import './styles.css';
import type { AnalysisResult, Want } from './engine/analysis';
import type { ArrayConfig } from './engine/types';
import { download, fmt, isDark } from './ui/plot';
import { PRESETS } from './ui/presets';
import { attachDescriptions } from './ui/describe';
import { buildInputCards } from './ui/inputs';
import { normalize, Store } from './ui/store';
import { activeTab } from './ui/tabs/active';
import { cutsTab } from './ui/tabs/cuts';
import { hardwareTab } from './ui/tabs/hardware';
import { layoutTab } from './ui/tabs/layout';
import { pattern3dTab } from './ui/tabs/pattern3d';
import { bandwidthTab, scanTab } from './ui/tabs/scan';
import { systemTab } from './ui/tabs/system';
import type { Tab } from './ui/tabs/types';
import { uvTab } from './ui/tabs/uvmap';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/* ---------- theme ---------- */
const savedTheme = localStorage.getItem('antenna-lab-theme');
document.documentElement.dataset.theme = savedTheme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const store = new Store();

/* ---------- header ---------- */
const presetSel = $<HTMLSelectElement>('#preset');
presetSel.add(new Option('Presets…', ''));
PRESETS.forEach((p, i) => presetSel.add(new Option(p.name, String(i))));
presetSel.addEventListener('change', () => {
  if (presetSel.value !== '') store.replace(structuredClone(PRESETS[+presetSel.value]));
  presetSel.value = '';
});
$('#export').addEventListener('click', () => download(`${store.cfg.name.replace(/\W+/g, '_') || 'array'}.json`, JSON.stringify(store.cfg, null, 2), 'application/json'));
const fileIn = $<HTMLInputElement>('#import-file');
$('#import').addEventListener('click', () => fileIn.click());
fileIn.addEventListener('change', async () => {
  const f = fileIn.files?.[0];
  if (!f) return;
  try {
    store.replace(normalize(JSON.parse(await f.text())));
  } catch (e) {
    alert(`Could not read ${f.name}: ${e}`);
  }
  fileIn.value = '';
});
$('#reset').addEventListener('click', () => store.replace(structuredClone(PRESETS[0])));
$('#theme').addEventListener('click', () => {
  document.documentElement.dataset.theme = isDark() ? 'light' : 'dark';
  localStorage.setItem('antenna-lab-theme', document.documentElement.dataset.theme!);
  if (lastResult) renderAll(lastResult);
});
const nameIn = $<HTMLInputElement>('#cfg-name');
nameIn.addEventListener('input', () => store.set({ name: nameIn.value }));

buildInputCards($('#inputs'), store);
$('#to-inputs').addEventListener('click', () => $('#inputs').scrollIntoView({ behavior: 'smooth', block: 'start' }));

/* ---------- operating point ---------- */
interface Op {
  key: 'fGHz' | 'f0GHz' | 'theta0' | 'phi0';
  range: HTMLInputElement;
  num: HTMLInputElement;
}
const ops: Op[] = (['f0GHz', 'fGHz', 'theta0', 'phi0'] as const).map((key) => {
  const wrap = document.querySelector(`[data-op="${key}"]`)!;
  const range = wrap.querySelector('input[type=range]') as HTMLInputElement;
  const num = wrap.querySelector('input[type=number]') as HTMLInputElement;
  const set = (v: string) => {
    const x = parseFloat(v);
    if (Number.isFinite(x) && x > (key.startsWith('f') ? 0 : -1e9)) store.set({ [key]: x } as Partial<ArrayConfig>);
  };
  range.addEventListener('input', () => set(range.value));
  num.addEventListener('change', () => set(num.value));
  return { key, range, num };
});
function syncOps(cfg: ArrayConfig) {
  for (const o of ops) {
    if (o.key === 'fGHz') {
      const lo = cfg.f0GHz * Math.max(0.2, 1 - Math.max(cfg.sweepPct, 40) / 100);
      const hi = cfg.f0GHz * (1 + Math.max(cfg.sweepPct, 40) / 100);
      o.range.min = String(+lo.toPrecision(4));
      o.range.max = String(+hi.toPrecision(4));
      o.range.step = String(+(cfg.f0GHz / 1000).toPrecision(3));
    }
    if (o.key === 'f0GHz') {
      o.range.min = String(+(cfg.f0GHz / 2).toPrecision(3));
      o.range.max = String(+(cfg.f0GHz * 2).toPrecision(3));
      o.range.step = String(+(cfg.f0GHz / 1000).toPrecision(3));
    }
    const v = cfg[o.key];
    if (document.activeElement !== o.range) o.range.value = String(v);
    if (document.activeElement !== o.num) o.num.value = String(+(+v).toPrecision(6));
  }
  nameIn.value = cfg.name;
}
$('#f-reset').addEventListener('click', () => store.set({ fGHz: store.cfg.f0GHz }));

let anim = 0;
const animBtn = $<HTMLButtonElement>('#animate');
animBtn.addEventListener('click', () => {
  if (anim) {
    cancelAnimationFrame(anim);
    anim = 0;
    animBtn.textContent = '▶ Sweep θ₀';
    return;
  }
  animBtn.textContent = '■ Stop';
  let th = store.cfg.theta0;
  let dir = 1;
  let lastT = 0;
  const step = (ts: number) => {
    if (ts - lastT > 90 && !busy) {
      lastT = ts;
      th += dir * 2;
      if (th >= 70) dir = -1;
      if (th <= 0) dir = 1;
      store.set({ theta0: Math.max(0, Math.min(70, th)) });
    }
    anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
});

/* ---------- tabs ---------- */
const tabs: Tab[] = [layoutTab(), hardwareTab(), cutsTab(), uvTab(), pattern3dTab(), scanTab(), activeTab(), bandwidthTab(), systemTab()];
const nav = $('#tabs');
const panels = $('#panels');
let active = localStorage.getItem('antenna-lab-tab') ?? 'cuts';
if (!tabs.some((t) => t.id === active)) active = 'cuts';
const panelOf = new Map<string, HTMLElement>();
for (const t of tabs) {
  const b = document.createElement('button');
  b.role = 'tab';
  b.textContent = t.title;
  b.dataset.tab = t.id;
  b.dataset.desc = `Tab: ${t.title}`;
  b.addEventListener('click', () => activate(t.id));
  nav.append(b);
  const p = document.createElement('div');
  p.className = 'panel';
  p.role = 'tabpanel';
  panels.append(p);
  panelOf.set(t.id, p);
  t.mount(p, store);
  // definitions for anything selected in this tab, in a bar pinned to the bottom of the view
  const bar = document.createElement('div');
  bar.className = 'floating';
  p.append(bar);
  attachDescriptions(p, bar);
}
attachDescriptions([$('.opbar'), $('#metrics'), nav], $('#top-desc'));
function activate(id: string) {
  active = id;
  localStorage.setItem('antenna-lab-tab', id);
  nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
  panelOf.forEach((p, k) => (p.hidden = k !== id));
  schedule();
}

/* ---------- worker scheduling (latest wins) ---------- */
const worker = new Worker(new URL('./worker/pattern.worker.ts', import.meta.url), { type: 'module' });
let busy = false;
let pending = false;
let reqId = 0;
let lastResult: AnalysisResult | null = null;
let lastCfg: ArrayConfig = store.cfg;
const status = $('#status');

function schedule() {
  if (busy) {
    pending = true;
    return;
  }
  busy = true;
  pending = false;
  const tab = tabs.find((t) => t.id === active)!;
  const want: Want = tab.want;
  lastCfg = store.cfg;
  status.textContent = 'computing…';
  status.classList.add('busy');
  worker.postMessage({ id: ++reqId, cfg: lastCfg, want });
}

worker.onmessage = (e: MessageEvent<{ id: number; result?: AnalysisResult; error?: string }>) => {
  busy = false;
  status.classList.remove('busy');
  if (e.data.error) {
    status.textContent = `error: ${e.data.error}`;
  } else if (e.data.result) {
    lastResult = e.data.result;
    renderAll(lastResult);
    status.textContent = `${fmt(lastResult.ms, 0)} ms`;
  }
  if (pending) schedule();
};

function renderAll(r: AnalysisResult) {
  renderMetrics(r, lastCfg);
  const tab = tabs.find((t) => t.id === active)!;
  try {
    tab.render(r, lastCfg);
  } catch (err) {
    console.error(err);
  }
}

function renderMetrics(r: AnalysisResult, cfg: ArrayConfig) {
  const m = r.metrics;
  const cur = r.system.archs.find((a) => a.arch === cfg.architecture)!;
  const items: [string, string, string?][] = [
    ['Directivity @ θ₀', `${fmt(m.dirSteerDbi, 2)} dBi`, `realized gain ${fmt(m.gainSteerDbi, 2)} dBi`],
    ['Beamwidth', `${fmt(m.hpbwScan, 2)}° × ${fmt(m.hpbwOrtho, 2)}°`, 'scan plane × orthogonal'],
    ['Peak sidelobe', `${fmt(Math.max(m.sllScan, m.sllOrtho), 1)} dB`, 'principal cuts'],
    ['Pointing', `${fmt(m.pointingTheta, 2)}°`, `error ${m.pointingErr >= 0 ? '+' : ''}${fmt(m.pointingErr, 2)}°`],
    ['G/T', `${fmt(cur.rx.gtDbK, 2)} dB/K`, `NF ${fmt(cur.rx.nfDb, 2)} dB`],
    ['EIRP', `${fmt(r.system.tx.eirpDbw, 1)} dBW`, `${fmt(r.system.tx.totalRfDbm - 30, 1)} dBW RF`],
    ['Elements', m.nElements.toLocaleString(), `${fmt(m.dxLambda, 2)} λ × ${fmt(m.dyLambda, 2)} λ at f`],
  ];
  if (m.couplingOn) items.splice(4, 0, ['Active match', `VSWR ≤ ${fmt(m.maxVswr, 2)}:1`, `mismatch loss ${fmt(-m.mismatchDb, 2)} dB`]);
  $('#metrics').innerHTML = items.map(([a, b, c]) => `<div class="metric"><span class="label">${a}</span><span class="value">${b}</span>${c ? `<span class="sub">${c}</span>` : ''}</div>`).join('');
  const w = $('#warnings');
  w.innerHTML = r.warnings.map((x) => `<div class="warning" role="status"><span class="icon" aria-hidden="true">⚠</span><span class="sr">Warning:</span> ${x}</div>`).join('');
}

store.subscribe((cfg) => {
  syncOps(cfg);
  for (const t of tabs) t.sync?.(cfg);
  schedule();
});

syncOps(store.cfg);
for (const t of tabs) t.sync?.(store.cfg);
activate(active);
window.addEventListener('resize', () => lastResult && renderAll(lastResult));
