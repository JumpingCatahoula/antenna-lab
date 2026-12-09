// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - plotly.js-dist-min ships without its own types
import PlotlyLib from 'plotly.js-dist-min';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Plotly: any = PlotlyLib;

const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const BLUE_RAMP = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'];

export const isDark = () => document.documentElement.dataset.theme === 'dark';

export function theme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const dark = isDark();
  const ramp = dark ? [...BLUE_RAMP].reverse() : BLUE_RAMP;
  return {
    surface: v('--surface-1'),
    text: v('--text-primary'),
    text2: v('--text-secondary'),
    grid: v('--grid'),
    axis: v('--axis'),
    series: dark ? SERIES_DARK : SERIES_LIGHT,
    seq: ramp.map((c, i) => [i / (ramp.length - 1), c] as [number, string]),
  };
}

/** Fixed slot per entity so a toggle never repaints the survivors. */
export const SLOT = { main: 0, bandLo: 1, bandHi: 2, beam: [3, 4, 6, 5, 7, 3, 4, 6], cross: 7 } as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function baseLayout(extra: Record<string, any> = {}) {
  const t = theme();
  const axis = {
    gridcolor: t.grid,
    linecolor: t.axis,
    zerolinecolor: t.grid,
    tickfont: { color: t.text2, size: 11 },
    title: { font: { color: t.text2, size: 12 } },
    automargin: true,
  };
  return {
    paper_bgcolor: t.surface,
    plot_bgcolor: t.surface,
    font: { family: 'Inter, "Segoe UI", system-ui, sans-serif', color: t.text, size: 12 },
    margin: { l: 60, r: 20, t: 36, b: 50 },
    legend: { orientation: 'h', y: 1.02, yanchor: 'bottom', x: 0, font: { color: t.text, size: 11 }, bgcolor: 'rgba(0,0,0,0)' },
    hoverlabel: { bgcolor: t.surface, bordercolor: t.axis, font: { color: t.text } },
    ...extra,
    xaxis: { ...axis, ...(extra.xaxis ?? {}) },
    yaxis: { ...axis, ...(extra.yaxis ?? {}) },
  };
}

const CONFIG = {
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
  toImageButtonOptions: { format: 'png', scale: 2 },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function draw(div: HTMLElement, data: any[], layout: any) {
  Plotly.react(div, data, layout, CONFIG);
  // legend clicks also ask for a definition (Plotly still toggles the trace)
  const d = div as HTMLElement & { on?: (ev: string, fn: (e: any) => boolean | void) => void; __descHooked?: boolean };
  if (!d.__descHooked && d.on) {
    d.__descHooked = true;
    d.on('plotly_legendclick', (e: any) => {
      const name = e?.data?.[e.curveNumber]?.name;
      if (name) div.dispatchEvent(new CustomEvent('describe-label', { bubbles: true, detail: { label: `Legend: ${name}`, title: name } }));
      return true;
    });
  }
}

/** Create a titled plot card with a CSV export button. */
export function plotCard(host: HTMLElement, title: string, cls = '') {
  const card = document.createElement('section');
  card.className = `card plot-card ${cls}`;
  const head = document.createElement('header');
  const h = document.createElement('h3');
  h.textContent = title;
  const btn = document.createElement('button');
  btn.className = 'ghost small';
  btn.textContent = 'CSV';
  btn.title = 'Download the plotted data as CSV';
  head.append(h, btn);
  const div = document.createElement('div');
  div.className = 'plot';
  card.append(head, div);
  host.append(card);
  let rows: () => (string | number)[][] = () => [];
  btn.addEventListener('click', () => downloadCsv(`${title.replace(/\W+/g, '_').toLowerCase()}.csv`, rows()));
  return {
    card,
    div,
    title: h,
    setCsv(fn: () => (string | number)[][]) {
      rows = fn;
    },
  };
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const text = rows.map((r) => r.map((v) => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toPrecision(8) : '') : `"${String(v).replace(/"/g, '""')}"`)).join(',')).join('\n');
  download(name, text, 'text/csv');
}

export function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Traces → CSV columns sharing the first trace's x. */
export function tracesCsv(xLabel: string, traces: { name: string; x: ArrayLike<number>; y: ArrayLike<number> }[]) {
  if (!traces.length) return [];
  const rows: (string | number)[][] = [[xLabel, ...traces.map((t) => t.name)]];
  const n = traces[0].x.length;
  for (let i = 0; i < n; i++) rows.push([traces[0].x[i], ...traces.map((t) => (t.x.length === n ? t.y[i] : NaN))]);
  return rows;
}

export const fmt = (v: number, d = 1, unit = '') => (Number.isFinite(v) ? `${v.toFixed(d)}${unit}` : '—');
