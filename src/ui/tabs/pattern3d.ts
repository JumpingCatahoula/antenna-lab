import type { AnalysisResult } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import { baseLayout, draw, plotCard, theme } from '../plot';
import type { Store } from '../store';
import { controlBar } from './controls';
import type { Tab } from './types';

export function pattern3dTab(): Tab {
  let card: ReturnType<typeof plotCard>;
  let ctrls: ReturnType<typeof controlBar>;
  let camera: unknown = null;

  return {
    id: '3d',
    title: '3-D pattern',
    want: { sphere: true },
    mount(host: HTMLElement, store: Store) {
      ctrls = controlBar(host, store, ['floorDb']);
      card = plotCard(host, '3-D directivity pattern (radius = dB above floor)', 'square');
    },
    sync(cfg) {
      ctrls.sync(cfg);
    },
    render(r: AnalysisResult, cfg: ArrayConfig) {
      ctrls.sync(cfg);
      const s = r.sphere;
      if (!s) return;
      const t = theme();
      const nt = s.theta.length;
      const np = s.phi.length;
      let peak = -Infinity;
      for (const v of s.dbi) peak = Math.max(peak, v);
      const floor = peak - cfg.floorDb;
      const X: number[][] = [];
      const Y: number[][] = [];
      const Z: number[][] = [];
      const C: number[][] = [];
      for (let ip = 0; ip < np; ip++) {
        const xr: number[] = [];
        const yr: number[] = [];
        const zr: number[] = [];
        const cr: number[] = [];
        const ph = (s.phi[ip] * Math.PI) / 180;
        for (let it = 0; it < nt; it++) {
          const th = (s.theta[it] * Math.PI) / 180;
          const d = s.dbi[ip * nt + it];
          const rr = Math.max(0, d - floor);
          xr.push(rr * Math.sin(th) * Math.cos(ph));
          yr.push(rr * Math.sin(th) * Math.sin(ph));
          zr.push(rr * Math.cos(th));
          cr.push(Math.max(d, floor));
        }
        X.push(xr);
        Y.push(yr);
        Z.push(zr);
        C.push(cr);
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const prev = (card.div as any).layout?.scene?.camera;
      if (prev) camera = prev;
      const ax = { showbackground: false, gridcolor: t.grid, zerolinecolor: t.axis, tickfont: { color: t.text2 }, showticklabels: false, title: { text: '' } };
      draw(
        card.div,
        [
          {
            type: 'surface',
            x: X,
            y: Y,
            z: Z,
            surfacecolor: C,
            cmin: floor,
            cmax: peak,
            colorscale: t.seq,
            colorbar: { title: { text: 'dBi', side: 'right' }, thickness: 12, outlinewidth: 0, tickfont: { color: t.text2 } },
            hovertemplate: '%{surfacecolor:.1f} dBi<extra></extra>',
            lighting: { ambient: 0.85, diffuse: 0.4, specular: 0.05 },
          },
        ],
        baseLayout({
          margin: { l: 0, r: 0, t: 10, b: 0 },
          scene: {
            aspectmode: 'data',
            xaxis: { ...ax, title: { text: 'x' } },
            yaxis: { ...ax, title: { text: 'y' } },
            zaxis: { ...ax, title: { text: 'z (broadside)' } },
            camera: camera ?? { eye: { x: 1.4, y: -1.4, z: 0.9 } },
            bgcolor: t.surface,
          },
        }),
      );
      card.setCsv(() => {
        const rows: (string | number)[][] = [['theta_deg', 'phi_deg', 'dBi']];
        for (let ip = 0; ip < np; ip++) for (let it = 0; it < nt; it++) rows.push([s.theta[it], s.phi[ip], s.dbi[ip * nt + it]]);
        return rows;
      });
    },
  };
}
