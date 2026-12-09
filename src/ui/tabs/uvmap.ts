import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, plotCard, theme } from '../plot';
import type { Store } from '../store';
import { controlBar } from './controls';
import type { Tab } from './types';

export function uvTab(): Tab {
  let card: ReturnType<typeof plotCard>;
  let ctrls: ReturnType<typeof controlBar>;
  let bound = false;
  let storeRef: Store;

  return {
    id: 'uv',
    title: 'u-v map',
    want: { uv: true },
    mount(host: HTMLElement, store: Store) {
      ctrls = controlBar(host, store, ['floorDb', 'uvRes', 'extendedUV']);
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent =
        'Click inside the visible circle to steer the beam there. Dashed circles are the visible region shifted by each grating-lobe (reciprocal-lattice) vector: a grating lobe appears whenever the scan point (◆) lies inside one of them.';
      host.append(note);
      card = plotCard(host, 'Pattern in direction-cosine space', 'square');
      storeRef = store;
    },
    sync(cfg) {
      ctrls.sync(cfg);
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      ctrls.sync(cfg);
      const uv = r.uv;
      if (!uv) return;
      const t = theme();
      const N = uv.u.length;
      const z: (number | null)[][] = [];
      for (let iv = 0; iv < N; iv++) {
        const row: (number | null)[] = new Array(N);
        for (let iu = 0; iu < N; iu++) {
          const v = uv.z[iv * N + iu];
          row[iu] = Number.isNaN(v) ? null : v;
        }
        z.push(row);
      }
      const zmax = Math.ceil(uv.peak);
      const R = uv.extended ? 2 : 1;
      const circle = (cx: number, cy: number, dash: string, color: string, width = 1) => ({
        type: 'circle', xref: 'x', yref: 'y', x0: cx - 1, x1: cx + 1, y0: cy - 1, y1: cy + 1, line: { color, width, dash },
      });
      const shapes = [circle(0, 0, 'solid', t.text, 1.5), ...uv.recip.map((p) => circle(p.u, p.v, 'dash', t.text2, 1))];
      draw(
        card.div,
        [
          {
            type: 'heatmap',
            x: Array.from(uv.u),
            y: Array.from(uv.v),
            z,
            zmin: zmax - cfg.floorDb,
            zmax,
            colorscale: t.seq,
            colorbar: { title: { text: uv.extended ? '|AF|² (dB)' : 'Directivity (dBi)', side: 'right' }, thickness: 12, outlinewidth: 0, tickfont: { color: t.text2 } },
            hovertemplate: 'u %{x:.3f}, v %{y:.3f}<br>%{z:.1f} dB<extra></extra>',
            zsmooth: false,
          },
          {
            type: 'scatter',
            mode: 'markers',
            x: [uv.scanU],
            y: [uv.scanV],
            name: 'Scan point',
            marker: { symbol: 'diamond', size: 10, color: t.surface, line: { color: t.text, width: 2 } },
            hovertemplate: `Scan θ₀=${cfg.theta0}°, φ₀=${cfg.phi0}°<extra></extra>`,
          },
        ],
        baseLayout({
          showlegend: false,
          xaxis: { title: { text: 'u = sin θ cos φ' }, range: [-R, R], constrain: 'domain', zeroline: false },
          yaxis: { title: { text: 'v = sin θ sin φ' }, range: [-R, R], scaleanchor: 'x', zeroline: false },
          shapes,
          margin: { l: 60, r: 20, t: 20, b: 50 },
        }),
      );
      card.setCsv(() => {
        const rows: (string | number)[][] = [['u', 'v', 'dB']];
        for (let iv = 0; iv < N; iv++) for (let iu = 0; iu < N; iu++) rows.push([uv.u[iu], uv.v[iv], uv.z[iv * N + iu]]);
        return rows;
      });
      if (!bound) {
        bound = true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (card.div as any).on('plotly_click', (ev: any) => {
          const p = ev.points?.[0];
          if (!p) return;
          const u = p.x as number;
          const v = p.y as number;
          const s = Math.hypot(u, v);
          if (s >= 0.999) return;
          const theta = Math.round((Math.asin(s) * 180) / Math.PI * 10) / 10;
          const phi = Math.round((Math.atan2(v, u) * 180) / Math.PI);
          storeRef.set({ theta0: theta, phi0: phi });
        });
      }
    },
  };
}
