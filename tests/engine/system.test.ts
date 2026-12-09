import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/engine/analysis';
import { fsplDb } from '../../src/engine/link';
import { powerBudget } from '../../src/engine/power';
import { adcNoiseFigure, adcSnrDb, cascade, rxSystem } from '../../src/engine/rfchain';
import { DEFAULT_CONFIG } from '../../src/engine/types';

describe('RF chain', () => {
  it('Friis cascade matches a hand calculation', () => {
    // 1 dB loss, LNA 2 dB / 20 dB, mixer 10 dB / 10 dB
    // F = 1.2589 + (1.5849-1)·1.2589 + (10-1)/(1.2589·... )
    const c = cascade([
      { name: 'loss', gainDb: -1, nfDb: 1 },
      { name: 'lna', gainDb: 20, nfDb: 2 },
      { name: 'mix', gainDb: 10, nfDb: 10 },
    ]);
    const F1 = 10 ** 0.1;
    const G1 = 10 ** -0.1;
    const F = F1 + (10 ** 0.2 - 1) / G1 + (10 - 1) / (G1 * 100);
    expect(c.nfDb).toBeCloseTo(10 * Math.log10(F), 6);
    expect(c.gainDb).toBeCloseTo(29, 6);
  });

  it('ADC ideal SNR = 6.02 b + 1.76 dB and ADC NF', () => {
    expect(adcSnrDb(12)).toBeCloseTo(74.0, 1);
    // P_FS 4 dBm, ENOB 10 → SNR 61.96; fs 500 MS/s → 87 dB-Hz
    expect(adcNoiseFigure({ adcFsDbm: 4, adcEnob: 10, adcFsMsps: 500 })).toBeCloseTo(4 - 61.96 - 86.99 + 174, 1);
  });

  it('G/T = D − 10 log T_sys', () => {
    const r = rxSystem({ ...DEFAULT_CONFIG, tAntK: 100 }, 'digital', 30, 256, 16);
    expect(r.gtDbK).toBeCloseTo(30 - 10 * Math.log10(100 + r.teK), 6);
    expect(r.adcChannels).toBe(256);
  });

  it('digital architecture needs more converters and data rate than analog', () => {
    const a = powerBudget(DEFAULT_CONFIG, 'analog', 256, 16);
    const s = powerBudget(DEFAULT_CONFIG, 'subarray', 256, 16);
    const d = powerBudget(DEFAULT_CONFIG, 'digital', 256, 16);
    expect(a.adcCount).toBe(1);
    expect(s.adcCount).toBe(16);
    expect(d.adcCount).toBe(256);
    expect(d.dataRateGbps).toBeCloseTo(256 * 500e6 * 12 * 2 / 1e9, 6);
  });

  it('free-space path loss at 10 GHz, 1 km ≈ 112.4 dB', () => {
    expect(fsplDb(1000, 10e9)).toBeCloseTo(112.44, 1);
  });
});

describe('full analysis', () => {
  it('runs end-to-end on the default configuration', () => {
    const r = analyze(DEFAULT_CONFIG, { cuts: true, uv: true, sphere: true, scan: true, freq: true });
    expect(r.metrics.nElements).toBe(256);
    expect(r.metrics.pointingErr).toBeLessThan(0.5);
    expect(r.metrics.dirSteerDbi).toBeGreaterThan(20);
    expect(r.metrics.dirSteerDbi).toBeLessThan(30);
    expect(r.cut!.traces.length).toBeGreaterThan(0);
    expect(r.scan!.dirDbi.length).toBeGreaterThan(10);
    const ttd = r.freq!.modes[1];
    const ps = r.freq!.modes[0];
    expect(ttd.ibwPct).toBeGreaterThanOrEqual(ps.ibwPct);
    expect(r.system.archs.length).toBe(3);
  });

  it('triangular lattice with elliptical aperture builds and analyses', () => {
    const r = analyze({ ...DEFAULT_CONFIG, lattice: 'tri', shape: 'ellipse', nx: 20, ny: 20, architecture: 'subarray' }, { cuts: true });
    expect(r.metrics.nElements).toBeLessThan(400);
    expect(r.metrics.nElements).toBeGreaterThan(250);
    expect(Number.isFinite(r.metrics.hpbwScan)).toBe(true);
  });
});
