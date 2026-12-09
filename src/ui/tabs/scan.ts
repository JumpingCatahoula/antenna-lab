import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, fmt, plotCard, SLOT, theme, tracesCsv } from '../plot';
import type { Store } from '../store';
import { controlBar } from './controls';
import type { Tab } from './types';

/** Shade scan angles that put a grating lobe in visible space. */
function glShapes(theta: number[], gl: boolean[], color: string) {
  const shapes: unknown[] = [];
  for (let i = 0; i < theta.length; i++) {
    if (!gl[i]) continue;
    const x0 = i === 0 ? theta[0] : (theta[i - 1] + theta[i]) / 2;
    const x1 = i === theta.length - 1 ? theta[i] : (theta[i] + theta[i + 1]) / 2;
    shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0, x1, y0: 0, y1: 1, fillcolor: color, opacity: 0.12, line: { width: 0 }, layer: 'below' });
  }
  return shapes;
}

export function scanTab(): Tab {
  let gain: ReturnType<typeof plotCard>;
  let bw: ReturnType<typeof plotCard>;
  let sll: ReturnType<typeof plotCard>;
  let note: HTMLElement;

  return {
    id: 'scan',
    title: 'Scan performance',
    want: { scan: true },
    mount(host: HTMLElement) {
      note = document.createElement('p');
      note.className = 'note';
      host.append(note);
      const grid = document.createElement('div');
      grid.className = 'grid-3';
      host.append(grid);
      gain = plotCard(grid, 'Directivity & realized gain vs scan angle');
      bw = plotCard(grid, 'Beamwidth vs scan angle');
      sll = plotCard(grid, 'Peak sidelobe vs scan angle');
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      const s = r.scan;
      if (!s) return;
      const t = theme();
      const shapes = glShapes(s.theta0, s.gratingLobe, t.series[SLOT.cross]);
      const x = s.theta0;
      const xa = { title: { text: `Scan angle θ₀ (deg), φ₀ = ${cfg.phi0}°` }, range: [0, 80] };
      const now = { type: 'line', x0: cfg.theta0, x1: cfg.theta0, yref: 'paper', y0: 0, y1: 1, line: { color: t.axis, width: 1, dash: 'dot' } };
      draw(
        gain.div,
        [
          { type: 'scatter', mode: 'lines+markers', name: 'Array', x, y: s.dirDbi, line: { color: t.series[SLOT.main], width: 2 }, marker: { size: 5 }, hovertemplate: '%{y:.2f} dBi<extra>Array</extra>' },
          ...(r.metrics.couplingOn
            ? [{ type: 'scatter', mode: 'lines+markers', name: 'Realized gain (radiator + active mismatch)', x, y: s.realizedDbi, line: { color: t.series[1], width: 2 }, marker: { size: 5 }, hovertemplate: '%{y:.2f} dBi<extra>Realized gain</extra>' }]
            : []),
          { type: 'scatter', mode: 'lines', name: 'Broadside × element pattern', x, y: s.idealDbi, line: { color: t.text2, width: 1.5, dash: 'dash' }, hovertemplate: '%{y:.2f} dBi<extra>Element-limited</extra>' },
        ],
        baseLayout({ hovermode: 'x unified', xaxis: xa, yaxis: { title: { text: 'Directivity at θ₀ (dBi)' } }, shapes: [...shapes, now] }),
      );
      draw(
        bw.div,
        [{ type: 'scatter', mode: 'lines+markers', name: 'HPBW (scan plane)', x, y: s.hpbw, line: { color: t.series[SLOT.main], width: 2 }, marker: { size: 5 }, hovertemplate: '%{y:.2f}°<extra></extra>' }],
        baseLayout({ showlegend: false, hovermode: 'x unified', xaxis: xa, yaxis: { title: { text: 'HPBW in scan plane (deg)' }, rangemode: 'tozero' }, shapes: [...shapes, now] }),
      );
      draw(
        sll.div,
        [{ type: 'scatter', mode: 'lines+markers', name: 'Peak sidelobe', x, y: s.sllDb, line: { color: t.series[SLOT.main], width: 2 }, marker: { size: 5 }, hovertemplate: '%{y:.1f} dB<extra></extra>' }],
        baseLayout({ showlegend: false, hovermode: 'x unified', xaxis: xa, yaxis: { title: { text: 'Peak sidelobe / grating lobe (dB)' } }, shapes: [...shapes, now] }),
      );
      const csv = () =>
        tracesCsv('theta0_deg', [
          { name: 'directivity_dBi', x, y: s.dirDbi },
          { name: 'element_limited_dBi', x, y: s.idealDbi },
          { name: 'realized_gain_dBi', x, y: s.realizedDbi },
          { name: 'active_mismatch_dB', x, y: s.mismatchDb },
          { name: 'hpbw_deg', x, y: s.hpbw },
          { name: 'sll_dB', x, y: s.sllDb },
          { name: 'pointing_error_deg', x, y: s.pointingErr },
        ]);
      [gain, bw, sll].forEach((c) => c.setCsv(csv));
      const i60 = s.theta0.findIndex((v) => v >= 60);
      const loss60 = i60 >= 0 ? s.dirDbi[i60] - s.dirDbi[0] : NaN;
      const glStart = s.theta0[s.gratingLobe.indexOf(true)];
      note.innerHTML = `Scan loss at 60°: <strong>${fmt(-loss60, 2)} dB</strong> relative to broadside. ${
        glStart !== undefined ? `Grating lobes enter visible space from θ₀ ≈ <strong>${glStart}°</strong> (shaded).` : 'No grating lobes up to 80° in this plane.'
      } Frequency ${cfg.fGHz} GHz.`;
    },
  };
}

export function bandwidthTab(): Tab {
  let point: ReturnType<typeof plotCard>;
  let loss: ReturnType<typeof plotCard>;
  let table: HTMLElement;
  let ctrls: ReturnType<typeof controlBar>;

  return {
    id: 'band',
    title: 'Wideband / squint',
    want: { freq: true },
    mount(host: HTMLElement, store: Store) {
      ctrls = controlBar(host, store, ['sweepPct']);
      const p = document.createElement('p');
      p.className = 'note';
      p.textContent =
        'Each steering architecture is evaluated with the same aperture, taper and errors while frequency moves away from f₀. Phase shifters are set at f₀ and squint; true time delay does not; a hybrid squints only within the subarray envelope.';
      host.append(p);
      const grid = document.createElement('div');
      grid.className = 'grid-2';
      host.append(grid);
      point = plotCard(grid, 'Beam pointing vs frequency');
      loss = plotCard(grid, 'Loss in the intended direction vs frequency');
      table = document.createElement('div');
      table.className = 'card';
      host.append(table);
    },
    sync(cfg) {
      ctrls.sync(cfg);
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      ctrls.sync(cfg);
      const fr = r.freq;
      if (!fr) return;
      const t = theme();
      const colors = [t.series[0], t.series[1], t.series[2], t.series[6]];
      const now = { type: 'line', x0: cfg.fGHz, x1: cfg.fGHz, yref: 'paper', y0: 0, y1: 1, line: { color: t.axis, width: 1, dash: 'dot' } };
      const xa = { title: { text: 'Frequency (GHz)' } };
      draw(
        point.div,
        [
          ...fr.modes.map((m, i) => ({ type: 'scatter', mode: 'lines', name: m.name, x: fr.fGHz, y: m.pointing, line: { color: colors[i], width: 2 }, hovertemplate: `%{y:.2f}°<extra>${m.name}</extra>` })),
          { type: 'scatter', mode: 'lines', name: `Intended θ₀ = ${cfg.theta0}°`, x: [fr.fGHz[0], fr.fGHz[fr.fGHz.length - 1]], y: [cfg.theta0, cfg.theta0], line: { color: t.text2, width: 1, dash: 'dash' }, hoverinfo: 'skip' },
        ],
        baseLayout({ hovermode: 'x unified', xaxis: xa, yaxis: { title: { text: 'Beam peak θ (deg)' } }, shapes: [now] }),
      );
      draw(
        loss.div,
        fr.modes.map((m, i) => ({ type: 'scatter', mode: 'lines', name: m.name, x: fr.fGHz, y: m.lossDb, line: { color: colors[i], width: 2 }, hovertemplate: `%{y:.2f} dB<extra>${m.name}</extra>` })),
        baseLayout({
          hovermode: 'x unified',
          xaxis: xa,
          yaxis: { title: { text: 'Directivity at θ₀ vs ideal TTD array (dB)' } },
          shapes: [now, { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: -1, y1: -1, line: { color: t.axis, width: 1, dash: 'dot' } }],
        }),
      );
      const csv = () => {
        const rows: (string | number)[][] = [['f_GHz', 'ideal_dBi', ...fr.modes.flatMap((m) => [`${m.name} pointing_deg`, `${m.name} dir_dBi`, `${m.name} loss_dB`])]];
        fr.fGHz.forEach((f, i) => rows.push([f, fr.ideal[i], ...fr.modes.flatMap((m) => [m.pointing[i], m.dirDbi[i], m.lossDb[i]])]));
        return rows;
      };
      point.setCsv(csv);
      loss.setCsv(csv);
      const f0 = cfg.f0GHz;
      table.innerHTML = `<header><h3>Instantaneous bandwidth (loss within 1 dB of ideal TTD at θ₀ = ${cfg.theta0}°)</h3></header>
        <table class="data"><thead><tr><th>Architecture</th><th>IBW</th><th>IBW (MHz)</th><th>Pointing at band edges</th></tr></thead><tbody>
        ${fr.modes
          .map((m) => {
            const cur = (cfg.architecture === 'analog' && m.name.startsWith(`Analog · ${cfg.elemSteer === 'ttd' ? 'true' : 'phase'}`)) || (cfg.architecture === 'subarray' && m.name.startsWith('Hybrid')) || (cfg.architecture === 'digital' && m.name.startsWith('Element'));
            const sat = m.ibwPct >= cfg.sweepPct - 1e-6;
            return `<tr class="${cur ? 'current' : ''}"><td>${m.name}${cur ? ' <span class="tag">current</span>' : ''}</td><td>${sat ? '≥ ' : ''}${fmt(m.ibwPct, 1)} %</td><td>${sat ? '≥ ' : ''}${fmt((m.ibwPct / 100) * f0 * 1000, 0)}</td><td>${fmt(m.pointing[0], 2)}° … ${fmt(m.pointing[m.pointing.length - 1], 2)}°</td></tr>`;
          })
          .join('')}
        </tbody></table>`;
    },
  };
}
