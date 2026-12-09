import { describe, expect, it } from 'vitest';
import { excitation, noErrors } from '../../src/engine/beamformer';
import { makeElement } from '../../src/engine/element';
import { buildGeometry } from '../../src/engine/geometry';
import { analyzeCut, gratingLobes, maxScanNoGratingLobe } from '../../src/engine/metrics';
import { cutPattern, radiatedPower } from '../../src/engine/pattern';
import { chebyshevWeights, computeTaper, taylorCoefficients, taylorLine } from '../../src/engine/taper';
import { DEFAULT_CONFIG, type ArrayConfig } from '../../src/engine/types';
import { C0, db10, linspace } from './helpers';

const F = 10e9;
const LAM = C0 / F;

function cfgOf(p: Partial<ArrayConfig>): ArrayConfig {
  return {
    ...DEFAULT_CONFIG,
    f0GHz: 10,
    fGHz: 10,
    dxMm: (LAM / 2) * 1000,
    dyMm: (LAM / 2) * 1000,
    taperX: 'uniform',
    taperY: 'uniform',
    qE: 0,
    qH: 0,
    psBits: 0,
    ttdLsbPs: 0,
    attLsbDb: 0,
    ampErrDb: 0,
    phaseErrDeg: 0,
    failPct: 0,
    theta0: 0,
    phi0: 0,
    elementLossDb: 0,
    couplingOn: false,
    ...p,
  };
}

/** Pattern cut (dB, normalised) in the φ=0 plane. */
function cutDb(cfg: ArrayConfig, fHz = F, step = 0.02) {
  const g = buildGeometry(cfg);
  const w = excitation(g, cfg, {
    fHz,
    f0Hz: cfg.f0GHz * 1e9,
    theta0: cfg.theta0,
    phi0: cfg.phi0,
    taper: computeTaper(g, cfg),
    errors: noErrors(g.n),
  });
  const el = makeElement(cfg);
  const th = linspace(-90, 90, Math.round(180 / step) + 1);
  const { co } = cutPattern(g, w, el, (2 * Math.PI * fHz) / C0, cfg.phi0, th);
  let mx = 0;
  for (const v of co) mx = Math.max(mx, v);
  return { th, db: Array.from(co, (v) => db10(Math.max(v / mx, 1e-30))), g, w, el };
}

describe('uniform linear array', () => {
  it('HPBW ≈ 0.886 λ/(N d) and first sidelobe −13.26 dB', () => {
    const N = 32;
    const cfg = cfgOf({ nx: N, ny: 1 });
    const { th, db } = cutDb(cfg);
    const m = analyzeCut(th, db);
    const expected = (0.886 / (N * 0.5)) / (Math.PI / 180);
    expect(m.hpbw).toBeGreaterThan(expected * 0.98);
    expect(m.hpbw).toBeLessThan(expected * 1.02);
    expect(m.sllDb).toBeGreaterThan(-13.4);
    expect(m.sllDb).toBeLessThan(-13.1);
  });
});

describe('directivity', () => {
  it('isotropic (hemisphere) planar array matches the exact sinc-sum directivity', () => {
    const cfg = cfgOf({ nx: 12, ny: 12 });
    const { g, w, el } = cutDb(cfg);
    const k = (2 * Math.PI * F) / C0;
    const P = radiatedPower(g, w, el, 'iso', k);
    const D = db10((4 * Math.PI * (g.n * g.n)) / P);
    // Hemisphere power = ½ · 4π Σ_mn sinc(k r_mn) for uniform, in-phase excitation
    let s = 0;
    for (let m = 0; m < g.n; m++)
      for (let n = 0; n < g.n; n++) {
        const r = Math.hypot(g.x[m] - g.x[n], g.y[m] - g.y[n]);
        s += r === 0 ? 1 : Math.sin(k * r) / (k * r);
      }
    const exact = db10((4 * Math.PI * g.n * g.n) / (2 * Math.PI * s));
    expect(Math.abs(D - exact)).toBeLessThan(0.05);
  });

  it('linear λ/2 isotropic array gives D = 2N (hemisphere)', () => {
    const cfg = cfgOf({ nx: 16, ny: 1 });
    const { g, w, el } = cutDb(cfg);
    const P = radiatedPower(g, w, el, 'iso', (2 * Math.PI * F) / C0);
    expect(Math.abs(db10((4 * Math.PI * g.n * g.n) / P) - db10(2 * g.n))).toBeLessThan(0.05);
  });

  it('large λ/2 planar array with cos θ elements approaches 4πA/λ²', () => {
    const cfg = cfgOf({ nx: 32, ny: 32, qE: 1, qH: 1 });
    const { g, w, el } = cutDb(cfg);
    const P = radiatedPower(g, w, el, 'cos1', (2 * Math.PI * F) / C0);
    const D = db10((4 * Math.PI * g.n * g.n) / P);
    const A = g.n * (LAM / 2) ** 2;
    expect(Math.abs(D - db10((4 * Math.PI * A) / LAM ** 2))).toBeLessThan(0.3);
  });
});

describe('tapers', () => {
  it('Dolph-Chebyshev weights give the specified equiripple sidelobes', () => {
    const w = chebyshevWeights(20, 30);
    expect(w.length).toBe(20);
    const cfg = cfgOf({ nx: 20, ny: 1, taperX: 'chebyshev', sllDb: 30 });
    const { th, db } = cutDb(cfg);
    expect(analyzeCut(th, db).sllDb).toBeCloseTo(-30, 0);
  });

  it('Chebyshev works for odd N', () => {
    const cfg = cfgOf({ nx: 21, ny: 1, taperX: 'chebyshev', sllDb: 35 });
    const { th, db } = cutDb(cfg);
    expect(Math.abs(analyzeCut(th, db).sllDb + 35)).toBeLessThan(0.3);
  });

  it('sampled Taylor (n̄=5, −30 dB) reaches its design sidelobe level', () => {
    const cfg = cfgOf({ nx: 40, ny: 1, taperX: 'taylor', sllDb: 30, nbar: 5 });
    const { th, db } = cutDb(cfg);
    expect(Math.abs(analyzeCut(th, db).sllDb + 30)).toBeLessThan(0.7);
  });

  it('Taylor line source is maximum at the centre and positive at the edge', () => {
    const Fm = taylorCoefficients(30, 5);
    expect(taylorLine(0, Fm)).toBeGreaterThan(taylorLine(1, Fm));
    expect(taylorLine(1, Fm)).toBeGreaterThan(0);
  });
});

describe('grating lobes', () => {
  it('appear when d > λ/(1+|sin θ0|)', () => {
    const g = { dx: 0.7 * LAM, dy: 0.7 * LAM, lattice: 'rect' as const };
    // threshold sin θ0 = λ/d − 1 = 0.4286 → θ0 ≈ 25.4°
    expect(gratingLobes(g, LAM, 20, 0).length).toBe(0);
    const gl = gratingLobes(g, LAM, 30, 0);
    expect(gl.length).toBeGreaterThan(0);
    expect(gl[0].u).toBeCloseTo(Math.sin(30 * (Math.PI / 180)) - 1 / 0.7, 6);
    expect(maxScanNoGratingLobe(g, LAM, 0)).toBeCloseTo((Math.asin(1 / 0.7 - 1) * 180) / Math.PI, 3);
  });

  it('equilateral triangular lattice scans further than a square lattice of equal element density', () => {
    const d = 0.62 * LAM;
    const tri = { dx: d, dy: (d * Math.sqrt(3)) / 2, lattice: 'tri' as const };
    const s = Math.sqrt(tri.dx * tri.dy);
    const sq = { dx: s, dy: s, lattice: 'rect' as const };
    const worst = (g: typeof tri | typeof sq) => {
      let m = 90;
      for (let phi = 0; phi < 180; phi += 5) m = Math.min(m, maxScanNoGratingLobe(g, LAM, phi));
      return m;
    };
    expect(worst(tri)).toBeGreaterThan(worst(sq));
  });

  it('pattern actually shows the grating lobe in the predicted direction', () => {
    const cfg = cfgOf({ nx: 24, ny: 1, dxMm: 0.8 * LAM * 1000, theta0: 30 });
    const { th, db } = cutDb(cfg);
    const thGL = (Math.asin(0.5 - 1 / 0.8) * 180) / Math.PI;
    const i = th.findIndex((t) => t >= thGL);
    expect(Math.max(...db.slice(i - 20, i + 20))).toBeGreaterThan(-3);
  });
});

describe('wideband steering', () => {
  const peakAt = (cfg: ArrayConfig, fHz: number) => {
    const { th, db } = cutDb(cfg, fHz, 0.01);
    return analyzeCut(th, db).peakTheta;
  };

  it('phase shifters squint: sin θ_peak = (f0/f) sin θ0', () => {
    const cfg = cfgOf({ nx: 48, ny: 1, theta0: 40, architecture: 'analog', elemSteer: 'phase' });
    const f = 1.1 * F;
    const expected = (Math.asin(Math.sin(40 * (Math.PI / 180)) / 1.1) * 180) / Math.PI;
    expect(peakAt(cfg, f)).toBeCloseTo(expected, 1);
  });

  it('true time delay does not squint', () => {
    const cfg = cfgOf({ nx: 48, ny: 1, theta0: 40, architecture: 'analog', elemSteer: 'ttd' });
    expect(peakAt(cfg, 1.1 * F)).toBeCloseTo(40, 1);
    expect(peakAt(cfg, 0.9 * F)).toBeCloseTo(40, 1);
  });

  it('hybrid subarray: TTD across subarrays keeps the beam inside the subarray envelope', () => {
    const cfg = cfgOf({ nx: 48, ny: 1, theta0: 40, architecture: 'subarray', subX: 4, subY: 1, elemSteer: 'phase', subSteer: 'ttd' });
    const ps = peakAt(cfgOf({ nx: 48, ny: 1, theta0: 40, elemSteer: 'phase' }), 1.1 * F);
    const hy = peakAt(cfg, 1.1 * F);
    expect(Math.abs(hy - 40)).toBeLessThan(Math.abs(ps - 40));
  });
});

describe('phase quantization', () => {
  it('peak quantization lobe for B bits is about −6 B dB', () => {
    for (const B of [3, 4]) {
      // A phase slope of exactly 1/2^(B+1)·LSB... use a slope where the quantisation error is periodic:
      // inter-element phase Δ = LSB / P with P large → sawtooth error, lobe ≈ 1/2^(2B)
      const lsb = 360 / 2 ** B;
      const delta = lsb / 7.3; // deg per element
      const theta0 = (Math.asin(delta / 180) * 180) / Math.PI; // k d sinθ = π sinθ for d = λ/2
      const cfg = cfgOf({ nx: 512, ny: 1, theta0, psBits: B, architecture: 'analog', elemSteer: 'phase', taperX: 'chebyshev', sllDb: 70 });
      const { th, db } = cutDb(cfg, F, 0.01);
      const m = analyzeCut(th, db);
      expect(m.sllDb).toBeGreaterThan(-6.02 * B - 3);
      expect(m.sllDb).toBeLessThan(-6.02 * B + 3);
    }
  });
});
