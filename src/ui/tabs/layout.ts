import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, fmt, plotCard, theme } from '../plot';
import type { Tab } from './types';

type ColorBy = 'amp' | 'phase' | 'sub' | 'gamma';

export function layoutTab(): Tab {
  let card: ReturnType<typeof plotCard>;
  let stats: HTMLElement;
  let colorBy: ColorBy = 'amp';
  let last: AnalysisResult | null = null;
  let lastCfg: ArrayConfig | null = null;

  const render = (r: AnalysisResult, cfg: ArrayConfig) => {
    last = r;
    lastCfg = cfg;
    const t = theme();
    const L = r.layout;
    const n = L.xMm.length;
    const m = r.metrics;
    const span = Math.max(m.apertureXMm, m.apertureYMm);
    const px = Math.max(card.div.clientWidth, 300) * 0.8;
    const size = Math.max(3, Math.min(22, (px / span) * Math.min(cfg.dxMm, cfg.dyMm) * 0.75));
    const ok: number[] = [];
    const bad: number[] = [];
    for (let i = 0; i < n; i++) (L.failed[i] ? bad : ok).push(i);
    const pick = (a: ArrayLike<number>, idx: number[]) => idx.map((i) => a[i]);

    let color: number[];
    let colorscale: unknown;
    let cbTitle: string;
    let cmin: number | undefined;
    let cmax: number | undefined;
    if (colorBy === 'amp') {
      color = pick(L.ampDb, ok);
      colorscale = t.seq.map(([p, c]) => [p, c]);
      cbTitle = 'Amplitude (dB)';
      cmax = 0;
      cmin = Math.min(-1, Math.floor(Math.min(...color)));
    } else if (colorBy === 'phase') {
      color = pick(L.phaseDeg, ok);
      colorscale = 'Twilight'; // cyclic data needs a cyclic scale
      cbTitle = 'Phase (deg)';
      cmin = -180;
      cmax = 180;
    } else if (colorBy === 'gamma' && L.activeGammaDb) {
      color = pick(L.activeGammaDb, ok);
      colorscale = t.seq.map(([p, c]) => [p, c]);
      cbTitle = 'Active |Γ| (dB)';
      cmin = Math.floor(Math.min(...color.filter(Number.isFinite)));
      cmax = Math.max(cmin + 1, Math.ceil(Math.max(...color.filter(Number.isFinite))));
    } else {
      color = pick(L.subParity, ok);
      colorscale = [
        [0, t.series[0]],
        [0.5, t.series[0]],
        [0.5, t.series[1]],
        [1, t.series[1]],
      ];
      cbTitle = '';
      cmin = 0;
      cmax = 1;
    }
    const vswr = (g: number) => {
      const m = Math.min(0.999, 10 ** (g / 20));
      return (1 + m) / (1 - m);
    };
    const hover = ok.map(
      (i) =>
        `x ${L.xMm[i].toFixed(1)} mm, y ${L.yMm[i].toFixed(1)} mm<br>amp ${L.ampDb[i].toFixed(2)} dB<br>phase ${L.phaseDeg[i].toFixed(1)}°<br>subarray ${L.sub[i] + 1}` +
        (L.activeGammaDb ? `<br>active |Γ| ${L.activeGammaDb[i].toFixed(1)} dB (VSWR ${vswr(L.activeGammaDb[i]).toFixed(2)})` : ''),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any[] = [
      {
        type: 'scattergl',
        mode: 'markers',
        name: 'Elements',
        x: pick(L.xMm, ok),
        y: pick(L.yMm, ok),
        text: hover,
        hoverinfo: 'text',
        marker: {
          size,
          symbol: 'square',
          color,
          colorscale,
          cmin,
          cmax,
          showscale: colorBy !== 'sub',
          colorbar: { title: { text: cbTitle, side: 'right' }, thickness: 12, outlinewidth: 0, tickfont: { color: t.text2 } },
          line: { width: size > 6 ? 1 : 0, color: t.surface },
        },
      },
    ];
    if (bad.length)
      data.push({
        type: 'scattergl',
        mode: 'markers',
        name: 'Failed',
        x: pick(L.xMm, bad),
        y: pick(L.yMm, bad),
        hoverinfo: 'x+y+name',
        marker: { size: Math.max(6, size * 0.8), symbol: 'x', color: t.text2, line: { width: 1.5, color: t.text2 } },
      });
    if (cfg.architecture === 'subarray')
      data.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Subarray phase centres',
        x: Array.from(L.subXMm),
        y: Array.from(L.subYMm),
        hoverinfo: 'x+y+name',
        marker: { size: 7, symbol: 'circle-open', color: t.text, line: { width: 2, color: t.text } },
      });
    const hx = m.apertureXMm / 2;
    const hy = m.apertureYMm / 2;
    const outline =
      cfg.shape === 'ellipse'
        ? { type: 'circle', x0: -hx, x1: hx, y0: -hy, y1: hy }
        : { type: 'rect', x0: -hx, x1: hx, y0: -hy, y1: hy };
    draw(
      card.div,
      data,
      baseLayout({
        showlegend: bad.length > 0 || cfg.architecture === 'subarray',
        xaxis: { title: { text: 'x (mm)' }, zeroline: false },
        yaxis: { title: { text: 'y (mm)' }, scaleanchor: 'x', zeroline: false },
        shapes: [{ ...outline, line: { color: t.axis, width: 1, dash: 'dot' } }],
        margin: { l: 60, r: 20, t: 30, b: 50 },
      }),
    );

    const lines: [string, string][] = [
      ['Elements', `${m.nElements.toLocaleString()}${r.layout.failed.some((f) => f) ? ` (${r.layout.failed.reduce((a, b) => a + b, 0)} failed)` : ''}`],
      ['Lattice', `${m.nx} × ${m.ny} ${cfg.lattice === 'tri' ? 'triangular' : 'rectangular'}`],
      ['Aperture', `${fmt(m.apertureXMm, 0)} × ${fmt(m.apertureYMm, 0)} mm`],
      ['Aperture (λ at f)', `${fmt(m.apertureXMm / m.lambdaMm, 1)} × ${fmt(m.apertureYMm / m.lambdaMm, 1)} λ`],
      ['Spacing at f', `${fmt(m.dxLambda, 3)} × ${fmt(m.dyLambda, 3)} λ`],
      ['Subarrays', cfg.architecture === 'subarray' ? `${m.nSub} of ${cfg.subX} × ${cfg.subY}` : '—'],
      ['Taper efficiency', `${fmt(m.taperEffDb, 2)} dB`],
      ['Grating-lobe-free scan', `${fmt(m.maxScanNoGL, 1)}° (φ₀) · ${fmt(m.maxScanNoGLOrtho, 1)}° (φ₀+90°)`],
    ];
    stats.innerHTML = `<dl>${lines.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
    card.setCsv(() => [
      ['x_mm', 'y_mm', 'amplitude_dB', 'phase_deg', 'subarray', 'failed', 'active_gamma_dB'],
      ...Array.from({ length: n }, (_, i) => [L.xMm[i], L.yMm[i], L.ampDb[i], L.phaseDeg[i], L.sub[i] + 1, L.failed[i], L.activeGammaDb ? L.activeGammaDb[i] : NaN]),
    ]);
  };

  return {
    id: 'layout',
    title: 'Layout',
    want: {},
    mount(host) {
      const grid = document.createElement('div');
      grid.className = 'two-col';
      host.append(grid);
      const left = document.createElement('div');
      const right = document.createElement('div');
      grid.append(left, right);
      card = plotCard(left, 'Element layout & excitation', 'tall');
      const sel = document.createElement('select');
      sel.className = 'inline-select';
      sel.setAttribute('aria-label', 'Colour elements by');
      sel.dataset.desc = 'Colour elements by';
      for (const [v, t] of [
        ['amp', 'Colour: amplitude'],
        ['phase', 'Colour: commanded phase'],
        ['sub', 'Colour: subarray'],
        ['gamma', 'Colour: active |Γ| (coupling)'],
      ])
        sel.add(new Option(t, v));
      sel.addEventListener('change', () => {
        colorBy = sel.value as ColorBy;
        if (last && lastCfg) render(last, lastCfg);
      });
      card.card.querySelector('header')!.insertBefore(sel, card.card.querySelector('header button'));
      const sc = document.createElement('section');
      sc.className = 'card';
      sc.innerHTML = '<header><h3>Array summary</h3></header>';
      stats = document.createElement('div');
      stats.className = 'stats';
      sc.append(stats);
      right.append(sc);
    },
    render,
  };
}
