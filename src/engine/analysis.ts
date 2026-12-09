/**
 * Orchestrates a full analysis of one configuration. Pure (no DOM) so it runs in the
 * worker and in unit tests.
 */
import { activeMatch, applyCoupling, buildCoupling, couplingValues, neighbourCouplingDb, precompensate, type ActiveMatch, type CouplingModel } from './coupling';
import { centralSubarray, excitation, makeErrors, type ElementErrors, type Excitation } from './beamformer';
import { makeElement, polarizationPorts, type ElementFn } from './element';
import { buildGeometry, type Geometry } from './geometry';
import { commBudget, radarBudget, type BudgetLine } from './link';
import { analyzeCut, gratingLobes, maxScanNoGratingLobe, reciprocalPoints, type CutMetrics, type GratingLobe } from './metrics';
import { afGrid, afLine, afPoints, couplingTable, latticeGrid, linspace, powerGridSize, radiatedPower } from './pattern';
import { powerBudget, type PowerResult } from './power';
import { rxSystem, txSystem, type RxResult, type TxResult } from './rfchain';
import { computeTaper, taperEfficiency } from './taper';
import type { Architecture, ArrayConfig, Complex, SteerMode } from './types';
import { C0, DEG, db10, dirToUV } from './units';

export interface Want {
  cuts?: boolean;
  uv?: boolean;
  sphere?: boolean;
  scan?: boolean;
  freq?: boolean;
  active?: boolean;
}

export interface Trace {
  name: string;
  x: Float64Array;
  y: Float64Array; // dBi or dB
  kind: 'main' | 'cross' | 'band' | 'beam' | 'element' | 'subarray';
}

export interface CutResult {
  plane: string;
  xLabel: string;
  traces: Trace[];
  metrics: CutMetrics;
}

export interface UVResult {
  extended: boolean;
  u: Float64Array;
  v: Float64Array;
  z: Float32Array; // dBi (standard) or normalised dB (extended), NaN = invisible
  scanU: number;
  scanV: number;
  recip: { u: number; v: number }[];
  peak: number;
}

export interface SphereResult {
  theta: Float64Array;
  phi: Float64Array;
  dbi: Float32Array; // index ip * nθ + it
}

export interface ScanResult {
  theta0: number[];
  dirDbi: number[];
  realizedDbi: number[]; // directivity − radiator loss + active mismatch
  mismatchDb: number[];
  idealDbi: number[];
  hpbw: number[];
  sllDb: number[];
  pointingErr: number[];
  gratingLobe: boolean[];
}

export interface FreqMode {
  name: string;
  pointing: number[];
  dirDbi: number[];
  lossDb: number[]; // relative to the ideal element-level TTD array at the same frequency
  ibwPct: number; // contiguous band around f0 with loss > -1 dB
}

export interface FreqResult {
  fGHz: number[];
  ideal: number[];
  modes: FreqMode[];
}

export interface ArchSummary {
  arch: Architecture;
  rx: RxResult;
  power: PowerResult;
}

export interface SystemResult {
  rxMismatchDb: number;
  txMismatchDb: number;
  rxDirDbi: number;
  rxGainDbi: number;
  txDirDbi: number;
  tx: TxResult;
  archs: ArchSummary[];
  link: { mode: 'comm' | 'radar'; receive?: BudgetLine[]; transmit?: BudgetLine[]; radar?: BudgetLine[]; fsplDb?: number };
}

export interface LayoutResult {
  xMm: Float64Array;
  yMm: Float64Array;
  amp: Float64Array;
  ampDb: Float64Array;
  phaseDeg: Float64Array;
  sub: Int32Array;
  subParity: Uint8Array;
  failed: Uint8Array;
  activeGammaDb: Float64Array | null;
  subXMm: Float64Array;
  subYMm: Float64Array;
}

export interface Metrics {
  nElements: number;
  nSub: number;
  nx: number;
  ny: number;
  apertureXMm: number;
  apertureYMm: number;
  dxLambda: number;
  dyLambda: number;
  lambdaMm: number;
  dirSteerDbi: number;
  gainSteerDbi: number; // realized: directivity − radiator loss − active mismatch
  couplingOn: boolean;
  mismatchDb: number; // 10 log η (≤ 0)
  maxVswr: number;
  meanGammaDb: number;
  neighbourXDb: number;
  neighbourYDb: number;
  peakDirDbi: number;
  pointingTheta: number;
  pointingErr: number;
  hpbwScan: number;
  hpbwOrtho: number;
  sllScan: number;
  sllOrtho: number;
  taperEffDb: number;
  crossPolDb: number;
  gratingLobes: GratingLobe[];
  maxScanNoGL: number;
  maxScanNoGLOrtho: number;
}

export interface AnalysisResult {
  metrics: Metrics;
  layout: LayoutResult;
  primary: { scan: CutResult; ortho: CutResult };
  cut?: CutResult;
  uv?: UVResult;
  sphere?: SphereResult;
  scan?: ScanResult;
  freq?: FreqResult;
  active?: ActiveResult;
  system: SystemResult;
  warnings: string[];
  ms: number;
}

/* ------------------------------------------------------------------------- */

interface Ctx {
  cfg: ArrayConfig;
  g: Geometry;
  taper: Float64Array;
  errors: ElementErrors;
  el: ElementFn;
  elKey: string;
  f0: number;
  cm: CouplingModel | null;
}

function makeCtx(cfg: ArrayConfig): Ctx {
  const g = buildGeometry(cfg);
  return {
    cfg,
    g,
    taper: computeTaper(g, cfg),
    errors: makeErrors(g, cfg),
    el: makeElement(cfg),
    elKey: [cfg.qE, cfg.qH, cfg.xpdDb, cfg.polarization, cfg.port].join(','),
    f0: cfg.f0GHz * 1e9,
    cm: buildCoupling(g, cfg),
  };
}

interface SteerSpec {
  fHz: number;
  theta0: number;
  phi0: number;
  architecture?: Architecture;
  elemSteer?: SteerMode;
  taper?: Float64Array;
  ideal?: boolean; // element-level TTD, no quantisation
  onlySub?: number;
}

/**
 * Element weights for one beam. With mutual coupling the result's re/im are the radiating
 * weights C·a, and `drive` holds the port excitation a (pre-compensated if enabled).
 */
function weights(c: Ctx, s: SteerSpec): Excitation {
  const exc = commanded(c, s);
  if (!c.cm) return exc;
  const drive = c.cfg.couplingComp ? precompensate(c.cm, exc, s.fHz) : { re: exc.re, im: exc.im };
  const eff = applyCoupling(c.cm, drive, s.fHz);
  return { ...exc, re: eff.re, im: eff.im, drive };
}

const driveOf = (w: Excitation): Complex => w.drive ?? w;

function commanded(c: Ctx, s: SteerSpec): Excitation {
  const cfg = s.ideal ? { ...c.cfg, architecture: 'digital' as const, digSteer: 'ttd' as const } : c.cfg;
  return excitation(c.g, cfg, {
    fHz: s.fHz,
    f0Hz: c.f0,
    theta0: s.theta0,
    phi0: s.phi0,
    taper: s.taper ?? c.taper,
    errors: c.errors,
    architecture: s.ideal ? 'digital' : s.architecture,
    elemSteer: s.elemSteer,
    onlySub: s.onlySub,
  });
}

/** Points along a cut: either a φ-plane (signed θ) or a line through the beam orthogonal to the scan plane. */
function cutPoints(kind: 'phi' | 'ortho', phiDeg: number, theta0: number, step: number) {
  if (kind === 'phi') {
    const n = Math.round(180 / step) + 1;
    const x = linspace(-90, 90, n);
    const us = new Float64Array(n);
    const vs = new Float64Array(n);
    const cp = Math.cos(phiDeg * DEG);
    const sp = Math.sin(phiDeg * DEG);
    for (let i = 0; i < n; i++) {
      const s = Math.sin(x[i] * DEG);
      us[i] = s * cp;
      vs[i] = s * sp;
    }
    const ts = Float64Array.from(x, (t) => Math.sin(t * DEG));
    return { x, us, vs, line: { u0: 0, v0: 0, du: cp, dv: sp, ts } as Line };
  }
  // Orthogonal cut through the beam: (u0,v0) + t·n, n ⟂ scan plane; x = great-circle angle from beam
  const { u: u0, v: v0 } = dirToUV(theta0, phiDeg);
  const s0sq = u0 * u0 + v0 * v0;
  const c0 = Math.cos(theta0 * DEG);
  const nx = -Math.sin(phiDeg * DEG);
  const ny = Math.cos(phiDeg * DEG);
  const span = Math.max(1e-6, (Math.acos(Math.min(1, s0sq)) / DEG) * 1);
  const n = Math.max(3, Math.round((2 * span) / step) + 1);
  const x = linspace(-span, span, n);
  const us = new Float64Array(n);
  const vs = new Float64Array(n);
  const ts = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // invert α = acos(s0² + c0·sqrt(c0² − t²)) for t
    const ca = Math.cos(x[i] * DEG);
    const w = c0 > 1e-9 ? (ca - s0sq) / c0 : 0;
    const t = Math.sign(x[i]) * Math.sqrt(Math.max(0, c0 * c0 - w * w));
    ts[i] = t;
    us[i] = u0 + t * nx;
    vs[i] = v0 + t * ny;
  }
  return { x, us, vs, line: { u0, v0, du: nx, dv: ny, ts } as Line };
}

/** Points on a straight line in u-v: (u0 + t·du, v0 + t·dv). */
interface Line {
  u0: number;
  v0: number;
  du: number;
  dv: number;
  ts: Float64Array;
}

function evalCo(c: Ctx, w: Complex, k: number, us: Float64Array, vs: Float64Array, withCross = false, line?: Line) {
  const af = line ? afLine(c.g, w, k, line.u0, line.v0, line.du, line.dv, line.ts) : afPoints(c.g, w, k, us, vs);
  const n = us.length;
  const co = new Float64Array(n);
  const cx = withCross ? new Float64Array(n) : undefined;
  for (let i = 0; i < n; i++) {
    const r = Math.min(1, Math.hypot(us[i], vs[i]));
    const e = c.el(Math.asin(r), Math.atan2(vs[i], us[i]));
    const a2 = af.re[i] ** 2 + af.im[i] ** 2;
    co[i] = a2 * e.co * e.co;
    if (cx) cx[i] = a2 * e.cross * e.cross;
  }
  return { co, cx };
}

const toDbi = (p: Float64Array, P: number) => Float64Array.from(p, (v) => db10(Math.max((4 * Math.PI * v) / P, 1e-30)));

function hpbwEstimateDeg(c: Ctx, fHz: number) {
  const lam = C0 / fHz;
  const L = 2 * Math.min(c.g.halfX, c.g.halfY);
  return (0.886 * lam) / Math.max(L, lam / 4) / DEG;
}

function coAt(c: Ctx, w: Complex, k: number, theta: number, phi: number) {
  const { u, v } = dirToUV(theta, phi);
  return evalCo(c, w, k, Float64Array.of(u), Float64Array.of(v)).co[0];
}

/* ------------------------------------------------------------------------- */

export function analyze(cfg: ArrayConfig, want: Want = {}): AnalysisResult {
  const t0 = performance.now();
  const c = makeCtx(cfg);
  const { g } = c;
  const warnings: string[] = [];
  if (g.n === 0) throw new Error('The array has no elements.');

  const f = cfg.fGHz * 1e9;
  const k = (2 * Math.PI * f) / C0;
  const lam = C0 / f;
  const { theta0, phi0 } = cfg;

  const wRx = weights(c, { fHz: f, theta0, phi0 });
  const P = radiatedPower(g, wRx, c.el, c.elKey, k);
  const step = Math.min(0.25, Math.max(0.01, hpbwEstimateDeg(c, f) / 16));

  // Primary cuts (always): scan plane and orthogonal through the beam
  const mkCut = (kind: 'phi' | 'ortho', phi: number, w: Complex, kk: number, PP: number, withCross = false) => {
    const pts = cutPoints(kind, phi, theta0, step);
    const ev = evalCo(c, w, kk, pts.us, pts.vs, withCross, pts.line);
    return { x: pts.x, co: toDbi(ev.co, PP), cx: ev.cx ? toDbi(ev.cx, PP) : undefined, pts };
  };
  const scanCut = mkCut('phi', phi0, wRx, k, P);
  const orthoCut = mkCut('ortho', phi0, wRx, k, P);
  const mScan = analyzeCut(scanCut.x, scanCut.co, theta0);
  const mOrtho = analyzeCut(orthoCut.x, orthoCut.co, 0);
  const primary = {
    scan: { plane: `φ = ${phi0}° (scan plane)`, xLabel: 'θ (deg)', traces: [{ name: 'Co-pol', x: scanCut.x, y: scanCut.co, kind: 'main' as const }], metrics: mScan },
    ortho: { plane: 'Orthogonal through beam', xLabel: 'Angle from beam (deg)', traces: [{ name: 'Co-pol', x: orthoCut.x, y: orthoCut.co, kind: 'main' as const }], metrics: mOrtho },
  };

  const dirSteer = db10((4 * Math.PI * coAt(c, wRx, k, theta0, phi0)) / P);
  const match: ActiveMatch | null = c.cm ? activeMatch(c.cm, driveOf(wRx), f) : null;
  const mismatchDb = match ? db10(match.eta) : 0;
  const nbc = neighbourCouplingDb(cfg, f);
  if (match && match.maxVswr > 3) warnings.push(`Active VSWR reaches ${match.maxVswr.toFixed(1)}:1 at this scan (mismatch loss ${(-mismatchDb).toFixed(2)} dB).`);
  // cross-pol at the beam peak, relative to co-pol
  const eAtBeam = c.el(theta0 * DEG, phi0 * DEG);
  const crossPolDb = eAtBeam.co > 0 ? 20 * Math.log10(Math.max(eAtBeam.cross, 1e-12) / eAtBeam.co) : -Infinity;

  const gls = gratingLobes(g, lam, theta0, phi0);
  if (gls.length) {
    const gl = gls[0];
    warnings.push(`Grating lobe in visible space at θ=${gl.theta.toFixed(1)}°, φ=${gl.phi.toFixed(0)}° (${gls.length} total).`);
  }
  if (cfg.architecture === 'analog' && cfg.nBeams > 1) warnings.push('An analog RF beamformer forms one beam per polarization port; extra beams need a digital or hybrid architecture.');
  if (cfg.architecture === 'subarray') {
    const sxL = (cfg.subX * g.dx) / lam;
    if (sxL > 1 && cfg.subSteer === 'ttd' && cfg.elemSteer === 'phase' && theta0 > 0)
      warnings.push(`Subarrays are ${sxL.toFixed(1)}λ wide: expect quantization (subarray grating) lobes when scanned off f0.`);
  }

  const metrics: Metrics = {
    nElements: g.n,
    nSub: g.nSub,
    nx: g.nx,
    ny: g.ny,
    apertureXMm: g.halfX * 2000,
    apertureYMm: g.halfY * 2000,
    dxLambda: g.dx / lam,
    dyLambda: g.dy / lam,
    lambdaMm: lam * 1000,
    dirSteerDbi: dirSteer,
    gainSteerDbi: dirSteer - cfg.elementLossDb + mismatchDb,
    couplingOn: Boolean(c.cm),
    mismatchDb,
    maxVswr: match ? match.maxVswr : 1,
    meanGammaDb: match ? match.meanGammaDb : -Infinity,
    neighbourXDb: nbc.xDb,
    neighbourYDb: nbc.yDb,
    peakDirDbi: Math.max(mScan.peakDb, mOrtho.peakDb),
    pointingTheta: mScan.peakTheta,
    pointingErr: mScan.peakTheta - theta0,
    hpbwScan: mScan.hpbw,
    hpbwOrtho: mOrtho.hpbw,
    sllScan: mScan.sllDb,
    sllOrtho: mOrtho.sllDb,
    taperEffDb: db10(taperEfficiency(c.taper)),
    crossPolDb,
    gratingLobes: gls,
    maxScanNoGL: maxScanNoGratingLobe(g, lam, phi0),
    maxScanNoGLOrtho: maxScanNoGratingLobe(g, lam, phi0 + 90),
  };

  const layout: LayoutResult = {
    xMm: Float64Array.from(g.x, (v) => v * 1000),
    yMm: Float64Array.from(g.y, (v) => v * 1000),
    amp: wRx.amp,
    ampDb: Float64Array.from(wRx.amp, (a) => (a > 0 ? 20 * Math.log10(a) : -99)),
    phaseDeg: Float64Array.from(wRx.phase, (p) => {
      const d = (p / DEG) % 360;
      return d > 180 ? d - 360 : d <= -180 ? d + 360 : d;
    }),
    sub: g.sub,
    subParity: Uint8Array.from(g.col, (col, i) => (Math.floor(col / Math.max(1, Math.round(cfg.subX))) + Math.floor(g.row[i] / Math.max(1, Math.round(cfg.subY)))) % 2),
    failed: c.errors.failed,
    activeGammaDb: match ? match.gammaDb : null,
    subXMm: Float64Array.from(g.subX, (v) => v * 1000),
    subYMm: Float64Array.from(g.subY, (v) => v * 1000),
  };

  const res: AnalysisResult = {
    metrics,
    layout,
    primary,
    system: systemAnalysis(c, wRx, k, dirSteer, mismatchDb),
    warnings,
    ms: 0,
  };

  if (want.cuts) res.cut = cutAnalysis(c, wRx, P, k, step, primary);
  if (want.uv) res.uv = uvAnalysis(c, wRx, P, k);
  if (want.sphere) res.sphere = sphereAnalysis(c, wRx, P, k);
  if (want.scan) res.scan = scanAnalysis(c, f);
  if (want.freq) res.freq = freqAnalysis(c);
  if (want.active) res.active = activeAnalysis(c, f);
  res.ms = performance.now() - t0;
  return res;
}

/* ------------------------------------------------------------------------- */

function cutAnalysis(c: Ctx, wRx: Complex, P: number, k: number, step: number, primary: AnalysisResult['primary']): CutResult {
  const { cfg } = c;
  const { theta0, phi0 } = cfg;
  const kind: 'phi' | 'ortho' = cfg.cutPlane === 'ortho' ? 'ortho' : 'phi';
  const phi = cfg.cutPlane === 'custom' ? cfg.cutPhiCustom : phi0;
  const base = cfg.cutPlane === 'scan' ? primary.scan : cfg.cutPlane === 'ortho' ? primary.ortho : null;
  const pts = cutPoints(kind, phi, theta0, step);
  const plane = base?.plane ?? `φ = ${phi}°`;
  const xLabel = kind === 'ortho' ? 'Angle from beam (deg)' : 'θ (deg)';

  const traces: Trace[] = [];
  const main = evalCo(c, wRx, k, pts.us, pts.vs, cfg.showCrossPol, pts.line);
  const mainDb = toDbi(main.co, P);
  traces.push({ name: `Co-pol @ ${cfg.fGHz} GHz`, x: pts.x, y: mainDb, kind: 'main' });
  if (main.cx) traces.push({ name: 'Cross-pol', x: pts.x, y: toDbi(main.cx, P), kind: 'cross' });

  if (cfg.showBandEdges && cfg.sweepPct > 0) {
    for (const s of [-1, 1]) {
      const fe = cfg.f0GHz * 1e9 * (1 + (s * cfg.sweepPct) / 200);
      const ke = (2 * Math.PI * fe) / C0;
      const we = weights(c, { fHz: fe, theta0, phi0 });
      const Pe = radiatedPower(c.g, we, c.el, c.elKey, ke, Math.min(301, powerGridSize(c.g, ke)));
      traces.push({ name: `${(fe / 1e9).toFixed(3)} GHz`, x: pts.x, y: toDbi(evalCo(c, we, ke, pts.us, pts.vs, false, pts.line).co, Pe), kind: 'band' });
    }
  }

  const nBeams = cfg.architecture === 'analog' ? 1 : Math.max(1, Math.round(cfg.nBeams));
  if (nBeams > 1) {
    const f = cfg.fGHz * 1e9;
    for (let b = 1; b < nBeams; b++) {
      const off = (b % 2 ? 1 : -1) * Math.ceil(b / 2) * cfg.beamSpacingDeg;
      let th = theta0 + off;
      let ph = phi0;
      if (th < 0) {
        th = -th;
        ph = phi0 + 180;
      }
      if (th > 89) continue;
      const wb = weights(c, { fHz: f, theta0: th, phi0: ph });
      const Pb = radiatedPower(c.g, wb, c.el, c.elKey, k, Math.min(301, powerGridSize(c.g, k)));
      traces.push({ name: `Beam ${b + 1} (${off > 0 ? '+' : ''}${off}°)`, x: pts.x, y: toDbi(evalCo(c, wb, k, pts.us, pts.vs, false, pts.line).co, Pb), kind: 'beam' });
    }
  }

  const peak = Math.max(...mainDb);
  if (cfg.showElement) {
    const y = new Float64Array(pts.x.length);
    for (let i = 0; i < y.length; i++) {
      const r = Math.min(1, Math.hypot(pts.us[i], pts.vs[i]));
      const e = c.el(Math.asin(r), Math.atan2(pts.vs[i], pts.us[i]));
      y[i] = peak + 20 * Math.log10(Math.max(e.co, 1e-15));
    }
    traces.push({ name: 'Element pattern (norm.)', x: pts.x, y, kind: 'element' });
  }
  if (cfg.showSubarray && cfg.architecture === 'subarray') {
    const ws = weights(c, { fHz: cfg.fGHz * 1e9, theta0, phi0, onlySub: centralSubarray(c.g) });
    const sp = evalCo(c, ws, k, pts.us, pts.vs, false, pts.line).co;
    let mx = 0;
    for (const v of sp) mx = Math.max(mx, v);
    traces.push({ name: 'Subarray pattern (norm.)', x: pts.x, y: Float64Array.from(sp, (v) => peak + db10(Math.max(v / mx, 1e-30))), kind: 'subarray' });
  }
  return { plane, xLabel, traces, metrics: analyzeCut(pts.x, mainDb, kind === 'ortho' ? 0 : cfg.cutPlane === 'scan' ? theta0 : undefined) };
}

function uvAnalysis(c: Ctx, wRx: Complex, P: number, k: number): UVResult {
  const { cfg, g } = c;
  const N = Math.max(41, Math.min(401, Math.round(cfg.uvRes)));
  const R = cfg.extendedUV ? 2 : 1;
  const us = linspace(-R, R, N);
  const af = afGrid(g, wRx, k, us, us);
  const z = new Float32Array(N * N);
  let peak = -Infinity;
  if (cfg.extendedUV) {
    let mx = 0;
    for (let i = 0; i < N * N; i++) mx = Math.max(mx, af.re[i] ** 2 + af.im[i] ** 2);
    for (let i = 0; i < N * N; i++) z[i] = db10(Math.max((af.re[i] ** 2 + af.im[i] ** 2) / mx, 1e-30));
    peak = 0;
  } else {
    for (let iv = 0; iv < N; iv++) {
      for (let iu = 0; iu < N; iu++) {
        const i = iv * N + iu;
        const r = Math.hypot(us[iu], us[iv]);
        if (r > 1) {
          z[i] = NaN;
          continue;
        }
        const e = c.el(Math.asin(Math.min(1, r)), Math.atan2(us[iv], us[iu]));
        const d = db10(Math.max((4 * Math.PI * (af.re[i] ** 2 + af.im[i] ** 2) * e.co * e.co) / P, 1e-30));
        z[i] = d;
        if (d > peak) peak = d;
      }
    }
  }
  const lam = C0 / (cfg.fGHz * 1e9);
  const { u: scanU, v: scanV } = dirToUV(cfg.theta0, cfg.phi0);
  return { extended: cfg.extendedUV, u: us, v: us, z, scanU, scanV, recip: reciprocalPoints(g, lam, R + 1.5).map(({ u, v }) => ({ u, v })), peak };
}

function sphereAnalysis(c: Ctx, wRx: Complex, P: number, k: number): SphereResult {
  const nt = 61;
  const np = 121;
  const theta = linspace(0, 90, nt);
  const phi = linspace(0, 360, np);
  const us = new Float64Array(nt * np);
  const vs = new Float64Array(nt * np);
  for (let ip = 0; ip < np; ip++) {
    for (let it = 0; it < nt; it++) {
      const s = Math.sin(theta[it] * DEG);
      us[ip * nt + it] = s * Math.cos(phi[ip] * DEG);
      vs[ip * nt + it] = s * Math.sin(phi[ip] * DEG);
    }
  }
  const co = evalCo(c, wRx, k, us, vs).co;
  return { theta, phi, dbi: Float32Array.from(toDbi(co, P)) };
}

function scanAnalysis(c: Ctx, f: number): ScanResult {
  const { cfg, g } = c;
  const k = (2 * Math.PI * f) / C0;
  const lam = C0 / f;
  const M = Math.min(241, powerGridSize(g, k));
  const out: ScanResult = { theta0: [], dirDbi: [], realizedDbi: [], mismatchDb: [], idealDbi: [], hpbw: [], sllDb: [], pointingErr: [], gratingLobe: [] };
  const step = Math.min(0.25, Math.max(0.02, hpbwEstimateDeg(c, f) / 10));
  let d0 = NaN;
  for (let th = 0; th <= 80 + 1e-9; th += 2.5) {
    const w = weights(c, { fHz: f, theta0: th, phi0: cfg.phi0 });
    const P = radiatedPower(g, w, c.el, c.elKey, k, M);
    const d = db10((4 * Math.PI * coAt(c, w, k, th, cfg.phi0)) / P);
    if (th === 0) d0 = d;
    const pts = cutPoints('phi', cfg.phi0, th, step);
    const cut = toDbi(evalCo(c, w, k, pts.us, pts.vs, false, pts.line).co, P);
    const m = analyzeCut(pts.x, cut, th);
    const e = c.el(th * DEG, cfg.phi0 * DEG);
    out.theta0.push(th);
    out.dirDbi.push(d);
    const mm = c.cm ? db10(activeMatch(c.cm, driveOf(w), f).eta) : 0;
    out.mismatchDb.push(mm);
    out.realizedDbi.push(d - cfg.elementLossDb + mm);
    out.idealDbi.push(d0 + 20 * Math.log10(Math.max(e.co, 1e-9)) - 20 * Math.log10(Math.max(c.el(0, 0).co, 1e-9)));
    out.hpbw.push(m.hpbw);
    out.sllDb.push(m.sllDb);
    out.pointingErr.push(m.peakTheta - th);
    out.gratingLobe.push(gratingLobes(g, lam, th, cfg.phi0).length > 0);
  }
  return out;
}

function freqAnalysis(c: Ctx): FreqResult {
  const { cfg, g } = c;
  const nf = 31;
  const span = Math.max(1, cfg.sweepPct) / 100;
  const fs = Array.from({ length: nf }, (_, i) => c.f0 * (1 - span / 2 + (span * i) / (nf - 1)));
  const { theta0, phi0 } = cfg;
  const modes: { name: string; spec: Partial<SteerSpec> }[] = [
    { name: 'Analog · phase shifters', spec: { architecture: 'analog', elemSteer: 'phase' } },
    { name: 'Analog · true time delay', spec: { architecture: 'analog', elemSteer: 'ttd' } },
    { name: `Hybrid ${cfg.subX}×${cfg.subY} subarrays`, spec: { architecture: 'subarray' } },
    { name: `Element digital (${cfg.digSteer === 'ttd' ? 'TTD' : 'phase'})`, spec: { architecture: 'digital' } },
  ];
  const ideal: number[] = [];
  const out: FreqMode[] = modes.map((m) => ({ name: m.name, pointing: [], dirDbi: [], lossDb: [], ibwPct: 0 }));
  for (const fHz of fs) {
    const k = (2 * Math.PI * fHz) / C0;
    const M = Math.min(201, powerGridSize(g, k));
    const hb = hpbwEstimateDeg(c, fHz) / Math.max(0.2, Math.cos(theta0 * DEG));
    const sq = Math.abs(theta0 - Math.asin(Math.min(1, (Math.sin(theta0 * DEG) * c.f0) / fHz)) / DEG);
    const win = Math.min(60, sq + 4 * hb);
    const step = Math.max(0.005, hb / 12);
    const n = Math.max(5, Math.round((2 * win) / step) + 1);
    const th = linspace(theta0 - win, theta0 + win, n);
    const us = new Float64Array(n);
    const vs = new Float64Array(n);
    const ts = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = Math.sin(th[i] * DEG);
      ts[i] = s;
      us[i] = s * Math.cos(phi0 * DEG);
      vs[i] = s * Math.sin(phi0 * DEG);
    }
    const line: Line = { u0: 0, v0: 0, du: Math.cos(phi0 * DEG), dv: Math.sin(phi0 * DEG), ts };
    const wi = weights(c, { fHz, theta0, phi0, ideal: true });
    const Pi = radiatedPower(g, wi, c.el, c.elKey, k, M);
    const di = db10((4 * Math.PI * coAt(c, wi, k, theta0, phi0)) / Pi);
    ideal.push(di);
    modes.forEach((m, j) => {
      const w = weights(c, { fHz, theta0, phi0, ...m.spec });
      const Pm = radiatedPower(g, w, c.el, c.elKey, k, M);
      const cut = evalCo(c, w, k, us, vs, false, line).co;
      let pk = 0;
      for (let i = 1; i < n; i++) if (cut[i] > cut[pk]) pk = i;
      let pt = th[pk];
      if (pk > 0 && pk < n - 1) {
        const a = db10(cut[pk - 1]);
        const b = db10(cut[pk]);
        const cc = db10(cut[pk + 1]);
        const den = a - 2 * b + cc;
        if (den < 0) pt += ((0.5 * (a - cc)) / den) * step;
      }
      const d = db10((4 * Math.PI * coAt(c, w, k, theta0, phi0)) / Pm);
      out[j].pointing.push(pt);
      out[j].dirDbi.push(d);
      out[j].lossDb.push(d - di);
    });
  }
  // contiguous band around f0 with loss > -1 dB
  const i0 = Math.round((nf - 1) / 2);
  for (const m of out) {
    if (m.lossDb[i0] < -1) {
      m.ibwPct = 0;
      continue;
    }
    let lo = i0;
    while (lo > 0 && m.lossDb[lo - 1] >= -1) lo--;
    let hi = i0;
    while (hi < nf - 1 && m.lossDb[hi + 1] >= -1) hi++;
    m.ibwPct = ((fs[hi] - fs[lo]) / c.f0) * 100;
  }
  return { fGHz: fs.map((v) => v / 1e9), ideal, modes: out };
}

function systemAnalysis(c: Ctx, wRx: Excitation, k: number, rxDirDbi: number, rxMismatchDb: number): SystemResult {
  const { cfg, g } = c;
  // Transmit: uniform drive unless the taper is applied on Tx
  let wTx: Excitation = wRx;
  let txDir = rxDirDbi;
  if (!cfg.txTaper) {
    const ones = new Float64Array(g.n).fill(1);
    wTx = weights(c, { fHz: cfg.fGHz * 1e9, theta0: cfg.theta0, phi0: cfg.phi0, taper: ones });
    const Pt = radiatedPower(g, wTx, c.el, c.elKey, k);
    txDir = db10((4 * Math.PI * coAt(c, wTx, k, cfg.theta0, cfg.phi0)) / Pt);
  }
  // PA drive: incident waves, scaled so the strongest PA runs at the set back-off
  const dTx = driveOf(wTx);
  let sumA2 = 0;
  let maxA2 = 0;
  for (let i = 0; i < g.n; i++) {
    const p = dTx.re[i] ** 2 + dTx.im[i] ** 2;
    sumA2 += p;
    maxA2 = Math.max(maxA2, p);
  }
  if (maxA2 > 0) sumA2 /= maxA2;
  const txMismatchDb = c.cm ? db10(activeMatch(c.cm, dTx, cfg.fGHz * 1e9).eta) : 0;
  const tx = txSystem(cfg, sumA2, txDir + txMismatchDb);
  // receive: active mismatch reduces the effective aperture
  const rxEff = rxDirDbi + rxMismatchDb;
  const archs: ArchSummary[] = (['analog', 'subarray', 'digital'] as const).map((arch) => ({
    arch,
    rx: rxSystem(cfg, arch, rxEff, g.n, g.nSub),
    power: powerBudget(cfg, arch, g.n, g.nSub),
  }));
  const cur = archs.find((a) => a.arch === cfg.architecture)!;
  let link: SystemResult['link'];
  if (cfg.linkMode === 'comm') {
    const b = commBudget(cfg, cur.rx.gtDbK, tx.eirpDbw);
    link = { mode: 'comm', receive: b.receive, transmit: b.transmit, fsplDb: b.fsplDb };
  } else {
    const b = radarBudget(cfg, tx.eirpDbw, rxEff, cur.rx.tsysK);
    link = { mode: 'radar', radar: b.lines };
  }
  return { rxMismatchDb, txMismatchDb, rxDirDbi, rxGainDbi: rxDirDbi - cfg.elementLossDb + rxMismatchDb, txDirDbi: txDir, tx, archs, link };
}

export interface ActiveCut {
  phi: number;
  theta: Float64Array;
  isolated: Float64Array; // isolated element gain (dBi, co-pol)
  centre: Float64Array; // embedded (active) element gain, dBi
  edge: Float64Array;
  corner: Float64Array;
}

export interface ActiveScan {
  phi: number;
  theta0: number[];
  centreGammaDb: number[];
  worstGammaDb: number[];
  mismatchDb: number[];
}

export interface ActiveResult {
  on: boolean;
  cuts: ActiveCut[];
  scans: ActiveScan[];
  elements: { centre: number; edge: number; corner: number };
  positionsMm: { centre: [number, number]; edge: [number, number]; corner: [number, number] };
  neighbourXDb: number;
  neighbourYDb: number;
  selfDb: number;
}

/** Embedded element patterns and active reflection vs scan. */
function activeAnalysis(c: Ctx, f: number): ActiveResult {
  const { cfg, g } = c;
  const k = (2 * Math.PI * f) / C0;
  // representative elements: centre, middle of the left edge, lower-left corner
  let centre = 0;
  let edge = 0;
  let corner = 0;
  let bc = Infinity;
  let be = Infinity;
  let bk = Infinity;
  let xMin = Infinity;
  for (let i = 0; i < g.n; i++) xMin = Math.min(xMin, g.x[i]);
  for (let i = 0; i < g.n; i++) {
    const dc = Math.hypot(g.x[i], g.y[i]);
    if (dc < bc) [bc, centre] = [dc, i];
    const de = Math.abs(g.x[i] - xMin) * 1e3 + Math.abs(g.y[i]);
    if (de < be) [be, edge] = [de, i];
    const dk = g.x[i] / g.halfX + g.y[i] / g.halfY;
    if (dk < bk) [bk, corner] = [dk, i];
  }
  const unit = (m: number): Excitation => {
    const re = new Float64Array(g.n);
    const im = new Float64Array(g.n);
    re[m] = 1;
    if (!c.cm) return { re, im, amp: re, phase: im };
    const eff = applyCoupling(c.cm, { re, im }, f);
    return { re: eff.re, im: eff.im, amp: re, phase: im };
  };
  const lg = latticeGrid(g);
  const pIso = couplingTable(lg, c.el, c.elKey, k, powerGridSize(g, k)).C[0]; // ∫|e|² dΩ
  const s0 = c.cm ? 10 ** (cfg.selfMatchDb / 20) : 0;
  const isoEffDb = db10(Math.max(1e-6, 1 - s0 * s0));
  // Embedded efficiency of element m: power not reflected and not absorbed in the other ports' loads
  const sv = c.cm ? couplingValues(c.cm, f) : null;
  const embedded = (m: number) => {
    const w = unit(m);
    let lost = s0 * s0;
    if (c.cm && sv) for (let o = 0; o < c.cm.nOff; o++) if (c.cm.nb[m * c.cm.nOff + o] >= 0) lost += sv.re[o] ** 2 + sv.im[o] ** 2;
    return { w, P: radiatedPower(g, w, c.el, c.elKey, k), effDb: db10(Math.max(1e-6, 1 - lost)) };
  };
  const emb3 = { centre: embedded(centre), edge: embedded(edge), corner: embedded(corner) };
  const n = 721;
  const cuts: ActiveCut[] = [0, 90].map((phi) => {
    const pts = cutPoints('phi', phi, 0, 180 / (n - 1));
    const e2 = new Float64Array(pts.x.length);
    const iso = new Float64Array(pts.x.length);
    for (let i = 0; i < iso.length; i++) {
      const t = pts.x[i];
      const e = c.el(Math.abs(t) * DEG, (phi + (t < 0 ? 180 : 0)) * DEG);
      e2[i] = e.co * e.co;
      iso[i] = db10(Math.max((4 * Math.PI * e2[i]) / pIso, 1e-30)) + isoEffDb;
    }
    // realized embedded gain = directivity of the embedded pattern × embedded efficiency
    const emb = (x: { w: Excitation; P: number; effDb: number }) => {
      const af = afLine(g, x.w, k, 0, 0, pts.line.du, pts.line.dv, pts.line.ts);
      return Float64Array.from(e2, (v, i) => db10(Math.max((4 * Math.PI * v * (af.re[i] ** 2 + af.im[i] ** 2)) / x.P, 1e-30)) + x.effDb);
    };
    return { phi, theta: pts.x, isolated: iso, centre: emb(emb3.centre), edge: emb(emb3.edge), corner: emb(emb3.corner) };
  });
  const scans: ActiveScan[] = [];
  if (c.cm) {
    for (const phi of [0, 45, 90]) {
      const sc: ActiveScan = { phi, theta0: [], centreGammaDb: [], worstGammaDb: [], mismatchDb: [] };
      for (let th = 0; th <= 80 + 1e-9; th += 2) {
        const w = weights(c, { fHz: f, theta0: th, phi0: phi });
        const am = activeMatch(c.cm, driveOf(w), f);
        let worst = -Infinity;
        for (const v of am.gammaDb) if (v > worst) worst = v;
        sc.theta0.push(th);
        sc.centreGammaDb.push(am.gammaDb[centre]);
        sc.worstGammaDb.push(worst);
        sc.mismatchDb.push(db10(am.eta));
      }
      scans.push(sc);
    }
  }
  const nbc = neighbourCouplingDb(cfg, f);
  const mm = (i: number): [number, number] => [g.x[i] * 1000, g.y[i] * 1000];
  return {
    on: Boolean(c.cm),
    cuts,
    scans,
    elements: { centre, edge, corner },
    positionsMm: { centre: mm(centre), edge: mm(edge), corner: mm(corner) },
    neighbourXDb: nbc.xDb,
    neighbourYDb: nbc.yDb,
    selfDb: cfg.selfMatchDb,
  };
}

export { polarizationPorts };
