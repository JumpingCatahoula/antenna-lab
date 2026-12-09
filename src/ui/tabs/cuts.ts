import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, fmt, plotCard, SLOT, theme, tracesCsv } from '../plot';
import type { Store } from '../store';
import { controlBar } from './controls';
import type { Tab } from './types';

export function cutsTab(): Tab {
  let card: ReturnType<typeof plotCard>;
  let ctrls: ReturnType<typeof controlBar>;
  let info: HTMLElement;

  return {
    id: 'cuts',
    title: 'Pattern cuts',
    want: { cuts: true },
    mount(host: HTMLElement, store: Store) {
      ctrls = controlBar(host, store, ['cutPlane', 'cutPhiCustom', 'floorDb', 'showBandEdges', 'sweepPct', 'showCrossPol', 'showElement', 'showSubarray']);
      card = plotCard(host, 'Radiation pattern', 'tall');
      info = document.createElement('div');
      info.className = 'cut-info';
      host.append(info);
    },
    sync(cfg) {
      ctrls.sync(cfg);
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      ctrls.sync(cfg);
      const cut = r.cut;
      if (!cut) return;
      const t = theme();
      let beam = 0;
      let band = 0;
      const data = cut.traces.map((tr) => {
        let color = t.series[SLOT.main];
        let dash = 'solid';
        let width = 2;
        if (tr.kind === 'band') color = t.series[band++ ? SLOT.bandHi : SLOT.bandLo];
        else if (tr.kind === 'beam') color = t.series[SLOT.beam[beam++ % SLOT.beam.length]];
        else if (tr.kind === 'cross') color = t.series[SLOT.cross];
        else if (tr.kind === 'element' || tr.kind === 'subarray') {
          color = t.text2;
          dash = tr.kind === 'element' ? 'dot' : 'dash';
          width = 1.5;
        }
        return {
          type: 'scatter',
          mode: 'lines',
          name: tr.name,
          x: Array.from(tr.x),
          y: Array.from(tr.y),
          line: { color, width, dash },
          hovertemplate: `%{y:.2f} dBi<extra>${tr.name}</extra>`,
        };
      });
      const m = cut.metrics;
      const top = Math.ceil((m.peakDb + 3) / 5) * 5;
      const isScan = cfg.cutPlane === 'scan';
      const shapes = isScan
        ? [{ type: 'line', x0: cfg.theta0, x1: cfg.theta0, yref: 'paper', y0: 0, y1: 1, line: { color: t.axis, width: 1, dash: 'dot' } }]
        : [];
      const annotations = isScan
        ? [{ x: cfg.theta0, y: 1, yref: 'paper', text: `θ₀ = ${cfg.theta0}°`, showarrow: false, yanchor: 'bottom', font: { color: t.text2, size: 11 } }]
        : [];
      draw(
        card.div,
        data,
        baseLayout({
          hovermode: 'x unified',
          xaxis: { title: { text: cut.xLabel }, range: [Math.min(...cut.traces[0].x), Math.max(...cut.traces[0].x)] },
          yaxis: { title: { text: 'Directivity (dBi)' }, range: [top - cfg.floorDb, top] },
          shapes,
          annotations,
        }),
      );
      card.title.textContent = `Radiation pattern — ${cut.plane}`;
      card.setCsv(() => tracesCsv(cut.xLabel, cut.traces));
      const items: [string, string][] = [
        ['Peak', `${fmt(m.peakDb, 2)} dBi at ${fmt(m.peakTheta, 2)}°`],
        ['HPBW', `${fmt(m.hpbw, 2)}°`],
        ['Peak sidelobe', `${fmt(m.sllDb, 1)} dB at ${fmt(m.sllTheta, 1)}°`],
        ['Main lobe (first minima)', `${fmt(m.mainLo, 1)}° … ${fmt(m.mainHi, 1)}°`],
      ];
      info.innerHTML = items.map(([a, b]) => `<div class="kv"><span>${a}</span><strong>${b}</strong></div>`).join('');
    },
  };
}
