import type { AnalysisResult, ArchSummary } from '../../engine/analysis';
import type { BudgetLine } from '../../engine/link';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, fmt, plotCard, theme } from '../plot';
import type { Tab } from './types';

const ARCH_NAME = { analog: 'Analog RF', subarray: 'Hybrid subarray', digital: 'Element digital' } as const;

function budgetTable(title: string, lines: BudgetLine[]) {
  return `<section class="card"><header><h3>${title}</h3></header><table class="data budget"><tbody>${lines
    .map((l) => `<tr class="${l.emphasis ? 'em' : ''}"><td>${l.label}</td><td class="num">${fmt(l.value, 2)}</td><td class="unit">${l.unit}</td></tr>`)
    .join('')}</tbody></table></section>`;
}

const watts = (w: number) => (w >= 1000 ? `${fmt(w / 1000, 2)} kW` : w >= 1 ? `${fmt(w, 1)} W` : `${fmt(w * 1000, 0)} mW`);

export function systemTab(): Tab {
  let top: HTMLElement;
  let chart: ReturnType<typeof plotCard>;
  let bottom: HTMLElement;

  return {
    id: 'system',
    title: 'System & link',
    want: {},
    mount(host: HTMLElement) {
      top = document.createElement('div');
      host.append(top);
      const grid = document.createElement('div');
      grid.className = 'grid-2';
      host.append(grid);
      chart = plotCard(grid, 'DC power by architecture (receive)');
      bottom = document.createElement('div');
      grid.append(bottom);
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      const s = r.system;
      const t = theme();
      const cur = s.archs.find((a) => a.arch === cfg.architecture)!;
      const rows: [string, (a: ArchSummary) => string][] = [
        ['System noise figure', (a) => `${fmt(a.rx.nfDb, 2)} dB`],
        ['T_sys (T_ant + T_e)', (a) => `${fmt(a.rx.tsysK, 0)} K`],
        ['G/T', (a) => `${fmt(a.rx.gtDbK, 2)} dB/K`],
        ['ADC channels (I/Q pairs)', (a) => a.power.adcCount.toLocaleString()],
        ['Raw ADC data rate', (a) => `${fmt(a.power.dataRateGbps, a.power.dataRateGbps < 10 ? 2 : 0)} Gb/s`],
        ['Simultaneous beams', (a) => (Number.isFinite(a.power.maxBeams) ? `${a.power.maxBeams} (one per port)` : a.arch === 'subarray' ? 'many, within subarray beamwidth' : 'many (compute-limited)')],
        ['Channel dynamic range', (a) => `${fmt(a.rx.channelDrDb, 1)} dB`],
        ['Beamformed DR / SFDR gain', (a) => `+${fmt(a.rx.arrayDrGainDb, 1)} dB`],
        ['Receive DC power', (a) => watts(a.power.rxW.total)],
        ['Transmit DC power (PAs)', (a) => watts(a.power.txW.total)],
      ];
      const order = s.archs;
      top.innerHTML = `<section class="card"><header><h3>Where to digitize — architecture comparison</h3></header>
        <table class="data compare"><thead><tr><th></th>${order
          .map((a) => `<th class="${a.arch === cfg.architecture ? 'current' : ''}">${ARCH_NAME[a.arch]}${a.arch === cfg.architecture ? ' <span class="tag">current</span>' : ''}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map(([label, f]) => `<tr><td>${label}</td>${order.map((a) => `<td class="${a.arch === cfg.architecture ? 'current' : ''}">${f(a)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>
        <p class="note">Same aperture, receive directivity ${fmt(s.rxDirDbi, 2)} dBi at θ₀ for all three${r.metrics.couplingOn ? `; G/T includes ${fmt(-s.rxMismatchDb, 2)} dB active mismatch from coupling` : ''}. ${cfg.polarization === 'dualLin' || cfg.polarization === 'dualCP' ? 'Dual-polarized: channel counts and power include both ports.' : ''} Dynamic-range gain assumes ADC noise and spurs are uncorrelated across converters.</p></section>`;

      const cats = ['lna', 'ps', 'rx', 'adc', 'dbf'] as const;
      const names = { lna: 'LNAs', ps: 'Phase shifters / core chips', rx: 'Receivers', adc: 'ADCs', dbf: 'Digital beamformer' };
      draw(
        chart.div,
        cats.map((k, i) => ({
          type: 'bar',
          name: names[k],
          x: order.map((a) => ARCH_NAME[a.arch]),
          y: order.map((a) => a.power.rxW[k]),
          marker: { color: t.series[i], line: { color: t.surface, width: 2 } },
          hovertemplate: `%{y:.2f} W<extra>${names[k]}</extra>`,
        })),
        baseLayout({ barmode: 'stack', hovermode: 'closest', yaxis: { title: { text: 'Receive DC power (W)' } }, bargap: 0.45 }),
      );
      chart.setCsv(() => [['architecture', ...cats.map((k) => names[k]), 'tx_pa_W'], ...order.map((a) => [ARCH_NAME[a.arch], ...cats.map((k) => a.power.rxW[k]), a.power.txW.pa])]);

      const tx = s.tx;
      const txLines: BudgetLine[] = [
        ['PA output per element', tx.pePerElementDbm, 'dBm'],
        ['Total PA output', tx.totalRfDbm, 'dBm'],
        ['Radiated power (after losses)', tx.radiatedDbm, 'dBm'],
        [`Transmit directivity${cfg.txTaper ? ' (tapered)' : ' (uniform)'}`, s.txDirDbi, 'dBi'],
        ...(r.metrics.couplingOn ? [['Active mismatch (coupling)', s.txMismatchDb, 'dB']] : []),
        ['EIRP', tx.eirpDbw, 'dBW'],
      ].map(([label, value, unit]) => ({ label: label as string, value: value as number, unit: unit as string, emphasis: label === 'EIRP' }));
      const cascade = `<section class="card"><header><h3>Receive cascade — ${ARCH_NAME[cur.arch]}</h3></header>
        <table class="data"><thead><tr><th>Stage</th><th>Gain</th><th>NF</th><th>Cum. gain</th><th>Cum. NF</th></tr></thead><tbody>${cur.rx.stages
          .map((st) => `<tr><td>${st.name}</td><td class="num">${fmt(st.gainDb, 1)}</td><td class="num">${fmt(st.nfDb, 1)}</td><td class="num">${fmt(st.cumGainDb, 1)}</td><td class="num">${fmt(st.cumNfDb, 2)}</td></tr>`)
          .join('')}</tbody></table>
        <p class="note">Per-channel noise floor ${fmt(cur.rx.noiseFloorDbm, 1)} dBm in ${cfg.bwMHz} MHz; ADC full scale reached at ${fmt(cur.rx.fullScaleInDbm, 1)} dBm per element (coherent).</p></section>`;
      const link =
        s.link.mode === 'comm'
          ? budgetTable('Receive link (remote → array)', s.link.receive!) + budgetTable('Transmit link (array → remote)', s.link.transmit!)
          : budgetTable('Radar range equation', s.link.radar!);
      bottom.innerHTML = budgetTable('Transmit', txLines) + cascade;
      let extra = top.nextElementSibling?.nextElementSibling as HTMLElement | null;
      if (!extra || !extra.classList.contains('link-area')) {
        extra = document.createElement('div');
        extra.className = 'grid-2 link-area';
        top.parentElement!.append(extra);
      }
      extra.innerHTML = link;
    },
  };
}
