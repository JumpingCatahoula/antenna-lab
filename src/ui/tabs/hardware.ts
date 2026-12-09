import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, isDark, plotCard, theme } from '../plot';
import type { Tab } from './types';

/**
 * Physical, exploded 3-D view of the array hardware:
 *   z = 0     radiating board with patch elements and polarization feeds
 *   z = −L1   per-element RF front ends (core chips, or RF+ADC tiles when digital)
 *   z = −L2   receivers / ADCs at the point of digitization
 *   z = −L3   digital beamformer (hybrid and digital architectures)
 * plus an arrow along the commanded beam direction.
 */

type ColorBy = 'copper' | 'amp' | 'sub';

class Mesh {
  x: number[] = [];
  y: number[] = [];
  z: number[] = [];
  i: number[] = [];
  j: number[] = [];
  k: number[] = [];
  c: number[] = []; // per-vertex intensity

  quad(x0: number, x1: number, y0: number, y1: number, z: number, val = 0) {
    const b = this.x.length;
    this.x.push(x0, x1, x1, x0);
    this.y.push(y0, y0, y1, y1);
    this.z.push(z, z, z, z);
    this.c.push(val, val, val, val);
    this.i.push(b, b);
    this.j.push(b + 1, b + 2);
    this.k.push(b + 2, b + 3);
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, val = 0) {
    const b = this.x.length;
    for (const zz of [z0, z1]) {
      this.x.push(x0, x1, x1, x0);
      this.y.push(y0, y0, y1, y1);
      this.z.push(zz, zz, zz, zz);
      this.c.push(val, val, val, val);
    }
    const f = [
      [0, 1, 2], [0, 2, 3], // bottom
      [4, 6, 5], [4, 7, 6], // top
      [0, 5, 1], [0, 4, 5],
      [1, 6, 2], [1, 5, 6],
      [2, 7, 3], [2, 6, 7],
      [3, 4, 0], [3, 7, 4],
    ];
    for (const [a, bb, cc] of f) {
      this.i.push(b + a);
      this.j.push(b + bb);
      this.k.push(b + cc);
    }
  }

  /** Flat elliptical disk (triangle fan). */
  disk(rx: number, ry: number, z: number, seg = 96) {
    const b = this.x.length;
    this.x.push(0);
    this.y.push(0);
    this.z.push(z);
    this.c.push(0);
    for (let s = 0; s < seg; s++) {
      const a = (2 * Math.PI * s) / seg;
      this.x.push(rx * Math.cos(a));
      this.y.push(ry * Math.sin(a));
      this.z.push(z);
      this.c.push(0);
    }
    for (let s = 0; s < seg; s++) {
      this.i.push(b);
      this.j.push(b + 1 + s);
      this.k.push(b + 1 + ((s + 1) % seg));
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  trace(name: string, extra: Record<string, any>) {
    return { type: 'mesh3d', name, x: this.x, y: this.y, z: this.z, i: this.i, j: this.j, k: this.k, flatshading: true, hoverinfo: 'name', showscale: false, showlegend: true, ...extra };
  }
}

/** Polyline segments for scatter3d (null-separated). */
class Lines {
  x: (number | null)[] = [];
  y: (number | null)[] = [];
  z: (number | null)[] = [];
  seg(pts: [number, number, number][]) {
    for (const [a, b, c] of pts) {
      this.x.push(a);
      this.y.push(b);
      this.z.push(c);
    }
    this.x.push(null);
    this.y.push(null);
    this.z.push(null);
  }
}

const ARCH_LABEL = { analog: 'Analog RF beamformer', subarray: 'Hybrid: analog subarrays + digital', digital: 'Element-level digital' } as const;

export function hardwareTab(): Tab {
  let card: ReturnType<typeof plotCard>;
  let legend: HTMLElement;
  let colorBy: ColorBy = 'copper';
  let exploded = true;
  let last: AnalysisResult | null = null;
  let lastCfg: ArrayConfig | null = null;
  let camera: unknown = null;

  const render = (r: AnalysisResult, cfg: ArrayConfig) => {
    last = r;
    lastCfg = cfg;
    const t = theme();
    const dark = isDark();
    const L = r.layout;
    const m = r.metrics;
    const n = L.xMm.length;
    const hx = m.apertureXMm / 2;
    const hy = m.apertureYMm / 2;
    const span = Math.max(hx, hy) * 2;
    const gap = exploded ? span * 0.22 : span * 0.04;
    const zChip = -gap;
    const zAdc = -2 * gap;
    const zDbf = -3 * gap;
    const pitch = Math.min(cfg.dxMm, cfg.dyMm);
    const patch = pitch * 0.6; // ≈ λ/(2√εr) for a typical substrate at λ/2 pitch
    const boardT = Math.max(0.6, pitch * 0.08);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any[] = [];

    // --- radiating board ---
    const board = new Mesh();
    const margin = pitch * 0.3;
    if (cfg.shape === 'ellipse') {
      board.disk(hx + margin, hy + margin, -boardT);
      board.disk(hx + margin, hy + margin, 0);
    } else {
      board.box(-hx - margin, hx + margin, -hy - margin, hy + margin, -boardT, 0);
    }
    data.push(board.trace('Radiating board (substrate over ground)', { color: dark ? '#1f4d3a' : '#2f6f4f', opacity: 1, lighting: { ambient: 0.8, diffuse: 0.4 } }));

    // --- patches ---
    const ok = new Mesh();
    const bad = new Mesh();
    const zp = 0.02 * pitch;
    for (let e = 0; e < n; e++) {
      const x = L.xMm[e];
      const y = L.yMm[e];
      const val = colorBy === 'amp' ? Math.max(-30, L.ampDb[e]) : colorBy === 'sub' ? L.subParity[e] : 0;
      (L.failed[e] ? bad : ok).quad(x - patch / 2, x + patch / 2, y - patch / 2, y + patch / 2, zp, val);
    }
    const patchStyle =
      colorBy === 'copper'
        ? { color: '#c8873a' }
        : colorBy === 'amp'
          ? { intensity: ok.c, colorscale: t.seq, cmin: -30, cmax: 0, showscale: true, colorbar: { title: { text: 'Amplitude (dB)', side: 'right' }, thickness: 12, len: 0.6, outlinewidth: 0, tickfont: { color: t.text2 } } }
          : { intensity: ok.c, colorscale: [[0, t.series[0]], [0.5, t.series[0]], [0.5, t.series[1]], [1, t.series[1]]], cmin: 0, cmax: 1 };
    data.push(ok.trace(`Patch elements (${n - bad.x.length / 4})`, { ...patchStyle, lighting: { ambient: 0.9, diffuse: 0.3, specular: 0.4 } }));
    if (bad.x.length) data.push(bad.trace('Failed elements', { color: dark ? '#555555' : '#3a3a3a' }));

    // --- polarization feeds ---
    const feeds = new Lines();
    const zf = zp + 0.02 * pitch;
    const a = patch * 0.32;
    const cp = cfg.polarization === 'RHCP' || cfg.polarization === 'LHCP' || cfg.polarization === 'dualCP';
    const vert = cfg.polarization === 'V' || cfg.polarization === 'dualLin';
    const horiz = cfg.polarization === 'H' || cfg.polarization === 'dualLin';
    const showFeeds = n <= 6000;
    if (showFeeds) {
      for (let e = 0; e < n; e++) {
        const x = L.xMm[e];
        const y = L.yMm[e];
        if (vert) feeds.seg([[x, y - a, zf], [x, y + a, zf]]);
        if (horiz) feeds.seg([[x - a, y, zf], [x + a, y, zf]]);
        if (cp) {
          const pts: [number, number, number][] = [];
          for (let s = 0; s <= 12; s++) pts.push([x + a * Math.cos((s * Math.PI) / 6), y + a * Math.sin((s * Math.PI) / 6), zf]);
          feeds.seg(pts);
        }
      }
      const polName = { V: 'V-pol feed', H: 'H-pol feed', dualLin: 'Dual-linear feeds (V + H)', RHCP: 'RHCP (dual feed + 90° hybrid)', LHCP: 'LHCP (dual feed + 90° hybrid)', dualCP: 'Dual-CP (R + L ports)' }[cfg.polarization];
      data.push({ type: 'scatter3d', mode: 'lines', name: polName, ...feeds, line: { color: dark ? '#f5e6c8' : '#5a3510', width: 2 }, hoverinfo: 'name' });
    }

    // --- back-end layers ---
    const chip = new Mesh();
    const adc = new Mesh();
    const dbf = new Mesh();
    const wires = new Lines();
    const chipW = pitch * 0.42;
    const chipH = Math.max(0.6, gap * 0.12);
    const drawWires = n <= 1200;
    const subCount = L.subXMm.length;
    if (cfg.architecture !== 'digital') {
      for (let e = 0; e < n; e++) {
        const x = L.xMm[e];
        const y = L.yMm[e];
        chip.box(x - chipW / 2, x + chipW / 2, y - chipW / 2, y + chipW / 2, zChip - chipH, zChip);
        if (drawWires) wires.seg([[x, y, -boardT], [x, y, zChip]]);
      }
    } else {
      for (let e = 0; e < n; e++) {
        const x = L.xMm[e];
        const y = L.yMm[e];
        adc.box(x - chipW / 2, x + chipW / 2, y - chipW / 2, y + chipW / 2, zChip - chipH * 1.6, zChip);
        if (drawWires) wires.seg([[x, y, -boardT], [x, y, zChip]]);
      }
    }
    if (cfg.architecture === 'analog') {
      const s = Math.max(pitch * 2, span * 0.12);
      adc.box(-s / 2, s / 2, -s / 2, s / 2, zAdc - chipH * 3, zAdc);
      // combiner tree: every element's chip feeds one receiver
      if (drawWires) for (let e = 0; e < n; e++) wires.seg([[L.xMm[e], L.yMm[e], zChip - chipH], [0, 0, zAdc]]);
    } else if (cfg.architecture === 'subarray') {
      const sw = Math.max(pitch, Math.min(cfg.subX * cfg.dxMm, cfg.subY * cfg.dyMm) * 0.45);
      for (let s = 0; s < subCount; s++) {
        const x = L.subXMm[s];
        const y = L.subYMm[s];
        adc.box(x - sw / 2, x + sw / 2, y - sw / 2, y + sw / 2, zAdc - chipH * 2, zAdc);
      }
      if (drawWires) for (let e = 0; e < n; e++) wires.seg([[L.xMm[e], L.yMm[e], zChip - chipH], [L.subXMm[L.sub[e]], L.subYMm[L.sub[e]], zAdc]]);
    }
    if (cfg.architecture !== 'analog') {
      const w = Math.max(pitch * 3, span * 0.22);
      dbf.box(-w / 2, w / 2, -w * 0.35, w * 0.35, zDbf - chipH * 3, zDbf);
      const from = cfg.architecture === 'subarray' ? Array.from({ length: subCount }, (_, s) => [L.subXMm[s], L.subYMm[s], zAdc - chipH * 2]) : Array.from({ length: n }, (_, e) => [L.xMm[e], L.yMm[e], zChip - chipH * 1.6]);
      if (from.length <= 1200) for (const [x, y, z] of from) wires.seg([[x, y, z], [0, 0, zDbf]]);
    }
    const chipName = cfg.elemSteer === 'ttd' ? 'TTD + attenuator + LNA/PA core chips (one per element)' : 'Phase shifter + attenuator + LNA/PA core chips (one per element)';
    if (chip.x.length) data.push(chip.trace(chipName, { color: dark ? '#7f8c99' : '#5c6773' }));
    const adcName = cfg.architecture === 'analog' ? 'Receiver + ADC (single channel after RF combining)' : cfg.architecture === 'subarray' ? `Receivers + ADCs (one per subarray, ${subCount})` : `RF front end + receiver + ADC (one per element, ${n})`;
    data.push(adc.trace(adcName, { color: t.series[1] }));
    if (dbf.x.length) data.push(dbf.trace('Digital beamformer (FPGA / ASIC)', { color: t.series[6] }));
    if (wires.x.length) data.push({ type: 'scatter3d', mode: 'lines', name: 'RF / data paths', ...wires, line: { color: t.text2, width: 1 }, opacity: 0.35, hoverinfo: 'skip' });

    // --- beam direction ---
    const th = (cfg.theta0 * Math.PI) / 180;
    const ph = (cfg.phi0 * Math.PI) / 180;
    const len = span * 0.75;
    const d = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
    data.push({ type: 'scatter3d', mode: 'lines', name: `Beam θ₀=${cfg.theta0}°, φ₀=${cfg.phi0}°`, x: [0, d[0] * len], y: [0, d[1] * len], z: [0, d[2] * len], line: { color: t.series[0], width: 6 }, hoverinfo: 'name' });
    data.push({ type: 'cone', x: [d[0] * len], y: [d[1] * len], z: [d[2] * len], u: [d[0]], v: [d[1]], w: [d[2]], sizemode: 'absolute', sizeref: span * 0.08, anchor: 'tip', colorscale: [[0, t.series[0]], [1, t.series[0]]], showscale: false, hoverinfo: 'skip', name: 'Beam' });

    // layer labels
    const lx = hx + margin + span * 0.05;
    const labels: [number, string][] = [[0, 'Aperture'], [zChip, cfg.architecture === 'digital' ? 'Digitized at element' : 'Analog control']];
    if (cfg.architecture !== 'digital') labels.push([zAdc, cfg.architecture === 'analog' ? 'Digitized after full combine' : 'Digitized per subarray']);
    if (cfg.architecture !== 'analog') labels.push([zDbf, 'Digital beamforming']);
    data.push({ type: 'scatter3d', mode: 'text', x: labels.map(() => lx), y: labels.map(() => 0), z: labels.map((l) => l[0]), text: labels.map((l) => l[1]), textposition: 'middle right', textfont: { color: t.text2, size: 11 }, hoverinfo: 'skip', showlegend: false });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prev = (card.div as any).layout?.scene?.camera;
    if (prev) camera = prev;
    const ax = { showbackground: false, gridcolor: t.grid, zerolinecolor: t.axis, tickfont: { color: t.text2, size: 10 }, title: { font: { color: t.text2 } } };
    draw(
      card.div,
      data,
      baseLayout({
        margin: { l: 0, r: 0, t: 10, b: 0 },
        legend: { orientation: 'h', x: 0, y: 0, yanchor: 'top', font: { color: t.text, size: 11 }, bgcolor: 'rgba(0,0,0,0)' },
        scene: {
          aspectmode: 'data',
          xaxis: { ...ax, title: { text: 'x (mm)' } },
          yaxis: { ...ax, title: { text: 'y (mm)' } },
          zaxis: { ...ax, title: { text: 'z (mm, layers exploded)' } },
          camera: camera ?? { eye: { x: 1.35, y: -1.55, z: 0.45 }, center: { x: 0, y: 0, z: -0.2 } },
          bgcolor: t.surface,
        },
      }),
    );

    const items: [string, string][] = [
      ['Architecture', ARCH_LABEL[cfg.architecture]],
      ['Elements', `${n.toLocaleString()} on a ${cfg.lattice === 'tri' ? 'triangular' : 'rectangular'} ${cfg.dxMm} × ${cfg.dyMm} mm lattice`],
      ['Aperture', `${m.apertureXMm.toFixed(0)} × ${m.apertureYMm.toFixed(0)} mm (${(m.apertureXMm / m.lambdaMm).toFixed(1)} × ${(m.apertureYMm / m.lambdaMm).toFixed(1)} λ)`],
      ['Patch (drawn)', `${patch.toFixed(1)} mm square, 0.6 × pitch`],
      ['Ports per element', cfg.polarization === 'dualLin' || cfg.polarization === 'dualCP' ? '2' : cfg.polarization === 'RHCP' || cfg.polarization === 'LHCP' ? '2 feeds → 1 port via hybrid' : '1'],
      ['ADC channels', r.system.archs.find((x) => x.arch === cfg.architecture)!.power.adcCount.toLocaleString()],
    ];
    legend.innerHTML = `<dl>${items.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <p class="note">Schematic, not to scale in depth: layers are pulled apart so you can see where the signal is digitized. ${!showFeeds ? 'Feed markers hidden for very large arrays.' : ''}${!drawWires && n > 1200 ? ' Signal paths hidden above 1,200 elements.' : ''}</p>`;
  };

  return {
    id: 'hardware',
    title: 'Hardware 3-D',
    want: {},
    mount(host) {
      const grid = document.createElement('div');
      grid.className = 'two-col';
      host.append(grid);
      const left = document.createElement('div');
      const right = document.createElement('div');
      grid.append(left, right);
      card = plotCard(left, 'Physical array (exploded view)', 'square');
      const head = card.card.querySelector('header')!;
      const csvBtn = head.querySelector('button')!;
      csvBtn.hidden = true;
      const sel = document.createElement('select');
      sel.className = 'inline-select';
      sel.setAttribute('aria-label', 'Colour patches by');
      sel.dataset.desc = 'Colour patches by';
      for (const [v, tx] of [
        ['copper', 'Patches: copper'],
        ['amp', 'Patches: amplitude'],
        ['sub', 'Patches: subarray'],
      ])
        sel.add(new Option(tx, v));
      sel.addEventListener('change', () => {
        colorBy = sel.value as ColorBy;
        if (last && lastCfg) render(last, lastCfg);
      });
      const lab = document.createElement('label');
      lab.className = 'inline-check';
      lab.dataset.desc = 'Explode layers';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = exploded;
      cb.addEventListener('change', () => {
        exploded = cb.checked;
        camera = null;
        if (last && lastCfg) render(last, lastCfg);
      });
      lab.append(cb, ' Explode layers');
      const reset = document.createElement('button');
      reset.className = 'ghost small';
      reset.dataset.desc = 'Reset view';
      reset.textContent = 'Reset view';
      reset.addEventListener('click', () => {
        camera = null;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const d = card.div as any;
        if (d.layout?.scene) d.layout.scene.camera = undefined;
        if (last && lastCfg) render(last, lastCfg);
      });
      head.insertBefore(reset, csvBtn);
      head.insertBefore(lab, reset);
      head.insertBefore(sel, lab);
      const sc = document.createElement('section');
      sc.className = 'card';
      sc.innerHTML = '<header><h3>Hardware summary</h3></header>';
      legend = document.createElement('div');
      legend.className = 'stats';
      sc.append(legend);
      right.append(sc);
    },
    render,
  };
}
