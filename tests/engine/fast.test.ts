import { describe, expect, it } from 'vitest';
import { excitation, makeErrors } from '../../src/engine/beamformer';
import { makeElement } from '../../src/engine/element';
import { fft } from '../../src/engine/fft';
import { buildGeometry } from '../../src/engine/geometry';
import { afLine, afPoints, radiatedPower, radiatedPowerGrid } from '../../src/engine/pattern';
import { computeTaper } from '../../src/engine/taper';
import { DEFAULT_CONFIG, type ArrayConfig } from '../../src/engine/types';
import { C0 } from '../../src/engine/units';

function setup(p: Partial<ArrayConfig>) {
  const cfg = { ...DEFAULT_CONFIG, ...p };
  const g = buildGeometry(cfg);
  const w = excitation(g, cfg, {
    fHz: cfg.fGHz * 1e9,
    f0Hz: cfg.f0GHz * 1e9,
    theta0: cfg.theta0,
    phi0: cfg.phi0,
    taper: computeTaper(g, cfg),
    errors: makeErrors(g, { ...cfg, failPct: 5 }),
  });
  const el = makeElement(cfg);
  const key = [cfg.qE, cfg.qH, cfg.xpdDb, cfg.polarization, cfg.port].join(',');
  return { cfg, g, w, el, key, k: (2 * Math.PI * cfg.fGHz * 1e9) / C0 };
}

const CASES: [string, Partial<ArrayConfig>][] = [
  ['rect, phase-steered with errors and failures', { nx: 20, ny: 12, theta0: 35, phi0: 20 }],
  ['triangular ellipse, CP, off-f0 hybrid', { nx: 18, ny: 18, lattice: 'tri', shape: 'ellipse', polarization: 'RHCP', architecture: 'subarray', fGHz: 11.3, theta0: 50, phi0: -60 }],
  ['wide spacing (grating lobes)', { nx: 10, ny: 9, dxMm: 26, dyMm: 21, theta0: 40 }],
];

describe('fast paths match the reference implementations', () => {
  it('FFT round trip', () => {
    const re = Float64Array.from({ length: 16 }, (_, i) => Math.sin(i) + i);
    const im = Float64Array.from({ length: 16 }, (_, i) => Math.cos(3 * i));
    const r0 = re.slice();
    const i0 = im.slice();
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 16; i++) {
      expect(re[i] / 16).toBeCloseTo(r0[i], 10);
      expect(im[i] / 16).toBeCloseTo(i0[i], 10);
    }
  });

  for (const [name, p] of CASES) {
    it(`radiated power: ${name}`, () => {
      const { g, w, el, key, k } = setup(p);
      const fast = radiatedPower(g, w, el, key, k, 161);
      const ref = radiatedPowerGrid(g, w, el, key, k, 161);
      expect(Math.abs(fast / ref - 1)).toBeLessThan(1e-9);
    });

    it(`line cut: ${name}`, () => {
      const { g, w, k } = setup(p);
      for (const [u0, v0, du, dv] of [
        [0, 0, 1, 0],
        [0, 0, 0, 1],
        [0.3, -0.2, -0.5, Math.sqrt(0.75)],
      ]) {
        const ts = Float64Array.from({ length: 101 }, (_, i) => -1 + i / 50);
        const a = afLine(g, w, k, u0, v0, du, dv, ts);
        const b = afPoints(g, w, k, Float64Array.from(ts, (t) => u0 + t * du), Float64Array.from(ts, (t) => v0 + t * dv));
        for (let i = 0; i < ts.length; i++) {
          expect(a.re[i]).toBeCloseTo(b.re[i], 8);
          expect(a.im[i]).toBeCloseTo(b.im[i], 8);
        }
      }
    });
  }
});
