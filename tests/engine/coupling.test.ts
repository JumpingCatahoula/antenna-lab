import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/engine/analysis';
import { excitation, noErrors } from '../../src/engine/beamformer';
import { activeMatch, applyCoupling, buildCoupling, couplingValues, precompensate, selfMatch } from '../../src/engine/coupling';
import { buildGeometry } from '../../src/engine/geometry';
import { computeTaper } from '../../src/engine/taper';
import { DEFAULT_CONFIG, type ArrayConfig } from '../../src/engine/types';
import { C0, DEG } from '../../src/engine/units';

const ideal = (p: Partial<ArrayConfig>): ArrayConfig => ({
  ...DEFAULT_CONFIG,
  taperX: 'uniform',
  taperY: 'uniform',
  psBits: 0,
  attLsbDb: 0,
  ampErrDb: 0,
  phaseErrDeg: 0,
  failPct: 0,
  couplingOn: true,
  ...p,
});

function drive(cfg: ArrayConfig) {
  const g = buildGeometry(cfg);
  const a = excitation(g, cfg, {
    fHz: cfg.fGHz * 1e9,
    f0Hz: cfg.f0GHz * 1e9,
    theta0: cfg.theta0,
    phi0: cfg.phi0,
    taper: computeTaper(g, cfg),
    errors: noErrors(g.n),
  });
  return { g, a, cm: buildCoupling(g, cfg)! };
}

describe('mutual coupling model', () => {
  it('is reciprocal: S(Δ) = S(−Δ)', () => {
    const { cm } = drive(ideal({ nx: 12, ny: 12 }));
    const { re, im } = couplingValues(cm, 10e9);
    for (let o = 0; o < cm.nOff; o++) {
      const q = Array.from(cm.dx).findIndex((x, j) => Math.abs(x + cm.dx[o]) < 1e-12 && Math.abs(cm.dy[j] + cm.dy[o]) < 1e-12);
      expect(q).toBeGreaterThanOrEqual(0);
      expect(re[q]).toBeCloseTo(re[o], 12);
      expect(im[q]).toBeCloseTo(im[o], 12);
    }
  });

  it('interior active reflection equals the Floquet sum S₀ + Σ S(Δ) e^{−jk Δ·u₀}', () => {
    for (const [theta0, phi0] of [
      [0, 0],
      [40, 0],
      [35, 90],
      [50, 30],
    ]) {
      const cfg = ideal({ nx: 40, ny: 40, theta0, phi0, couplingRadiusLam: 2.5 });
      const { g, a, cm } = drive(cfg);
      const f = 10e9;
      const m = activeMatch(cm, a, f);
      let centre = 0;
      for (let i = 0; i < g.n; i++) if (Math.hypot(g.x[i], g.y[i]) < Math.hypot(g.x[centre], g.y[centre])) centre = i;
      const { re, im } = couplingValues(cm, f);
      const k = (2 * Math.PI * f) / C0;
      const u0 = Math.sin(theta0 * DEG) * Math.cos(phi0 * DEG);
      const v0 = Math.sin(theta0 * DEG) * Math.sin(phi0 * DEG);
      let gr = selfMatch(cm);
      let gi = 0;
      for (let o = 0; o < cm.nOff; o++) {
        const ph = -k * (cm.dx[o] * u0 + cm.dy[o] * v0);
        gr += re[o] * Math.cos(ph) - im[o] * Math.sin(ph);
        gi += re[o] * Math.sin(ph) + im[o] * Math.cos(ph);
      }
      expect(m.gammaRe[centre]).toBeCloseTo(gr, 9);
      expect(m.gammaIm[centre]).toBeCloseTo(gi, 9);
    }
  });

  it('vanishing coupling reproduces the uncoupled results', () => {
    const base = ideal({ nx: 16, ny: 16, theta0: 30 });
    const off = analyze({ ...base, couplingOn: false });
    const tiny = analyze({ ...base, couplingEdB: -300, couplingHdB: -300, selfMatchDb: -300 });
    expect(tiny.metrics.dirSteerDbi).toBeCloseTo(off.metrics.dirSteerDbi, 6);
    expect(tiny.metrics.mismatchDb).toBeCloseTo(0, 6);
  });

  it('digital pre-compensation makes the radiating weights match the commanded ones', () => {
    const { a, cm } = drive(ideal({ nx: 20, ny: 20, theta0: 30 }));
    const f = 10e9;
    const err = (w: { re: Float64Array; im: Float64Array }) => {
      let e = 0;
      let s = 0;
      for (let i = 0; i < a.re.length; i++) {
        e += (w.re[i] - a.re[i]) ** 2 + (w.im[i] - a.im[i]) ** 2;
        s += a.re[i] ** 2 + a.im[i] ** 2;
      }
      return Math.sqrt(e / s);
    };
    const plain = err(applyCoupling(cm, a, f));
    const comp = err(applyCoupling(cm, precompensate(cm, a, f), f));
    expect(plain).toBeGreaterThan(0.05);
    expect(comp).toBeLessThan(plain * 0.05);
  });

  it('realized gain includes the active mismatch; active element analysis runs', () => {
    const r = analyze(ideal({ nx: 16, ny: 16, theta0: 45 }), { active: true, scan: true });
    expect(r.metrics.mismatchDb).toBeLessThan(0);
    expect(r.metrics.gainSteerDbi).toBeCloseTo(r.metrics.dirSteerDbi - DEFAULT_CONFIG.elementLossDb + r.metrics.mismatchDb, 9);
    expect(r.active!.cuts.length).toBe(2);
    expect(r.active!.scans.length).toBe(3);
    // edge and centre embedded patterns differ when coupling is on
    const c = r.active!.cuts[0];
    let diff = 0;
    for (let i = 0; i < c.centre.length; i++) diff = Math.max(diff, Math.abs(c.centre[i] - c.edge[i]));
    expect(diff).toBeGreaterThan(0.5);
    for (let i = 0; i < r.scan!.theta0.length; i++) expect(r.scan!.realizedDbi[i]).toBeLessThanOrEqual(r.scan!.dirDbi[i]);
  });
});

describe('active element patterns', () => {
  it('equal the isolated pattern when coupling is off', () => {
    const r = analyze(ideal({ nx: 10, ny: 10, couplingOn: false }), { active: true });
    for (const c of r.active!.cuts)
      for (let i = 0; i < c.theta.length; i++) if (Math.abs(c.theta[i]) < 85) {
        expect(c.centre[i]).toBeCloseTo(c.isolated[i], 6);
        expect(c.corner[i]).toBeCloseTo(c.isolated[i], 6);
      }
  });

  it('are energy-consistent: embedded gain ≤ isolated-element directivity bound at broadside region on average', () => {
    const r = analyze(ideal({ nx: 16, ny: 16 }), { active: true });
    const c = r.active!.cuts[0];
    // integrate both over the cut (proxy): embedded power must not exceed isolated by more than ~1 dB on average
    let se = 0;
    let si = 0;
    for (let i = 0; i < c.theta.length; i++) {
      se += 10 ** (c.centre[i] / 10) * Math.abs(Math.sin((c.theta[i] * Math.PI) / 180));
      si += 10 ** (c.isolated[i] / 10) * Math.abs(Math.sin((c.theta[i] * Math.PI) / 180));
    }
    expect(10 * Math.log10(se / si)).toBeLessThan(1.5);
  });
});
