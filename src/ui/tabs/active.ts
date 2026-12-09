import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, fmt, plotCard, theme, tracesCsv } from '../plot';
import type { Tab } from './types';

/** Active (embedded) element patterns and active reflection vs scan. */
export function activeTab(): Tab {
  let cut0: ReturnType<typeof plotCard>;
  let cut90: ReturnType<typeof plotCard>;
  let gamma: ReturnType<typeof plotCard>;
  let loss: ReturnType<typeof plotCard>;
  let info: HTMLElement;
  let scanGrid: HTMLElement;

  return {
    id: 'active',
    title: 'Active element',
    want: { active: true },
    mount(host: HTMLElement) {
      info = document.createElement('div');
      host.append(info);
      const g1 = document.createElement('div');
      g1.className = 'grid-2';
      host.append(g1);
      cut0 = plotCard(g1, 'Embedded element gain — φ = 0° (xz) plane');
      cut90 = plotCard(g1, 'Embedded element gain — φ = 90° (yz) plane');
      scanGrid = document.createElement('div');
      scanGrid.className = 'grid-2';
      host.append(scanGrid);
      gamma = plotCard(scanGrid, 'Active reflection vs scan — centre element');
      loss = plotCard(scanGrid, 'Array mismatch loss vs scan');
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      const a = r.active;
      if (!a) return;
      const t = theme();
      const fmtPos = (p: [number, number]) => `(${p[0].toFixed(0)}, ${p[1].toFixed(0)}) mm`;
      info.innerHTML = a.on
        ? `<p class="note">Each element is excited alone with all other ports terminated. Coupled currents on its neighbours re-radiate, so the <strong>embedded (active) element pattern</strong> differs from the isolated one and varies across the aperture: an edge or corner element sees an asymmetric environment. Gains are realized: the embedded pattern's directivity × its embedded efficiency 1 − |S11|² − Σ|S<sub>n1</sub>|² (power reflected or absorbed in the neighbours' loads), with |S11| ${fmt(a.selfDb, 0)} dB. Nearest-neighbour coupling at ${cfg.fGHz} GHz: ${fmt(a.neighbourXDb, 1)} dB along x, ${fmt(a.neighbourYDb, 1)} dB along y.</p>`
        : `<p class="note"><strong>Mutual coupling is off</strong> — every element radiates its isolated pattern, so the embedded patterns below coincide. Turn on <em>Mutual coupling</em> in the Inputs area to see active element patterns and active reflection.</p>`;
      const names = {
        isolated: 'Isolated element',
        centre: `Centre element ${fmtPos(a.positionsMm.centre)}`,
        edge: `Edge element ${fmtPos(a.positionsMm.edge)}`,
        corner: `Corner element ${fmtPos(a.positionsMm.corner)}`,
      };
      const cutCards = [cut0, cut90];
      a.cuts.forEach((c, idx) => {
        const x = Array.from(c.theta);
        let top = -Infinity;
        for (const arr of [c.isolated, c.centre, c.edge, c.corner]) for (const v of arr) if (v > top) top = v;
        top = Math.ceil((top + 2) / 5) * 5;
        draw(
          cutCards[idx].div,
          [
            { type: 'scatter', mode: 'lines', name: names.isolated, x, y: Array.from(c.isolated), line: { color: t.text2, width: 1.5, dash: 'dash' }, hovertemplate: `%{y:.2f} dBi<extra>Isolated</extra>` },
            { type: 'scatter', mode: 'lines', name: names.centre, x, y: Array.from(c.centre), line: { color: t.series[0], width: 2 }, hovertemplate: `%{y:.2f} dBi<extra>Centre</extra>` },
            { type: 'scatter', mode: 'lines', name: names.edge, x, y: Array.from(c.edge), line: { color: t.series[1], width: 2 }, hovertemplate: `%{y:.2f} dBi<extra>Edge</extra>` },
            { type: 'scatter', mode: 'lines', name: names.corner, x, y: Array.from(c.corner), line: { color: t.series[2], width: 2 }, hovertemplate: `%{y:.2f} dBi<extra>Corner</extra>` },
          ],
          baseLayout({
            hovermode: 'x unified',
            xaxis: { title: { text: 'θ (deg)' }, range: [-90, 90], dtick: 30 },
            yaxis: { title: { text: 'Element gain (dBi)' }, range: [top - 30, top] },
          }),
        );
        cutCards[idx].setCsv(() =>
          tracesCsv('theta_deg', [
            { name: 'isolated_dBi', x: c.theta, y: c.isolated },
            { name: 'centre_dBi', x: c.theta, y: c.centre },
            { name: 'edge_dBi', x: c.theta, y: c.edge },
            { name: 'corner_dBi', x: c.theta, y: c.corner },
          ]),
        );
      });

      scanGrid.hidden = !a.on || !a.scans.length;
      if (!a.on || !a.scans.length) return;
      const planeColor = [t.series[0], t.series[1], t.series[2]];
      const now = { type: 'line', x0: cfg.theta0, x1: cfg.theta0, yref: 'paper', y0: 0, y1: 1, line: { color: t.axis, width: 1, dash: 'dot' } };
      draw(
        gamma.div,
        [
          ...a.scans.map((s, i) => ({ type: 'scatter', mode: 'lines', name: `φ₀ = ${s.phi}°`, x: s.theta0, y: s.centreGammaDb, line: { color: planeColor[i], width: 2 }, hovertemplate: `%{y:.1f} dB<extra>φ₀ = ${s.phi}°</extra>` })),
          ...a.scans.map((s, i) => ({ type: 'scatter', mode: 'lines', name: `Worst element, φ₀ = ${s.phi}°`, x: s.theta0, y: s.worstGammaDb, line: { color: planeColor[i], width: 1, dash: 'dot' }, hovertemplate: `%{y:.1f} dB<extra>worst, φ₀ = ${s.phi}°</extra>` })),
        ],
        baseLayout({
          hovermode: 'x unified',
          xaxis: { title: { text: 'Scan angle θ₀ (deg)' }, range: [0, 80] },
          yaxis: { title: { text: '|Γ_active| (dB)' } },
          shapes: [now, { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: -9.54, y1: -9.54, line: { color: t.axis, width: 1, dash: 'dash' } }],
          annotations: [{ xref: 'paper', x: 1, y: -9.54, text: 'VSWR 2:1', showarrow: false, xanchor: 'right', yanchor: 'bottom', font: { color: t.text2, size: 10 } }],
        }),
      );
      draw(
        loss.div,
        a.scans.map((s, i) => ({ type: 'scatter', mode: 'lines', name: `φ₀ = ${s.phi}°`, x: s.theta0, y: s.mismatchDb.map((v) => -v), line: { color: planeColor[i], width: 2 }, hovertemplate: `%{y:.2f} dB<extra>φ₀ = ${s.phi}°</extra>` })),
        baseLayout({ hovermode: 'x unified', xaxis: { title: { text: 'Scan angle θ₀ (deg)' }, range: [0, 80] }, yaxis: { title: { text: 'Active mismatch loss (dB)' }, rangemode: 'tozero' }, shapes: [now] }),
      );
      const csv = () => {
        const rows: (string | number)[][] = [['theta0_deg', ...a.scans.flatMap((s) => [`centre_gamma_dB_phi${s.phi}`, `worst_gamma_dB_phi${s.phi}`, `mismatch_loss_dB_phi${s.phi}`])]];
        a.scans[0].theta0.forEach((th, i) => rows.push([th, ...a.scans.flatMap((s) => [s.centreGammaDb[i], s.worstGammaDb[i], -s.mismatchDb[i]])]));
        return rows;
      };
      gamma.setCsv(csv);
      loss.setCsv(csv);
    },
  };
}
