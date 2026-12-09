import { reciprocalVectors, type Geometry } from './geometry';
import { dirToUV, uvToDir } from './units';

export interface CutMetrics {
  peakIdx: number;
  peakTheta: number;
  peakDb: number;
  hpbw: number; // deg (NaN if not resolved)
  sllDb: number; // highest sidelobe relative to peak (negative dB), -Infinity if none
  sllTheta: number;
  mainLo: number; // θ at the edges of the main lobe (first minima)
  mainHi: number;
}

/** Analyse a cut sampled at monotonically increasing θ. `db` in any reference. */
export function analyzeCut(theta: ArrayLike<number>, db: ArrayLike<number>, nearTheta?: number): CutMetrics {
  const n = db.length;
  let pk = 0;
  if (nearTheta === undefined) {
    for (let i = 1; i < n; i++) if (db[i] > db[pk]) pk = i;
  } else {
    // global max, but prefer the lobe that contains nearTheta if it is within 3 dB of the max
    let gmax = 0;
    for (let i = 1; i < n; i++) if (db[i] > db[gmax]) gmax = i;
    let near = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(theta[i] - nearTheta);
      if (d < bd) {
        bd = d;
        near = i;
      }
    }
    // climb from `near` to its local max
    let i = near;
    for (;;) {
      if (i + 1 < n && db[i + 1] > db[i]) i++;
      else if (i - 1 >= 0 && db[i - 1] > db[i]) i--;
      else break;
    }
    pk = db[i] >= db[gmax] - 3 ? i : gmax;
  }
  // Parabolic refinement of the peak
  let peakTheta = theta[pk];
  let peakDb = db[pk];
  if (pk > 0 && pk < n - 1) {
    const a = db[pk - 1];
    const b = db[pk];
    const c = db[pk + 1];
    const den = a - 2 * b + c;
    if (den < 0) {
      const off = (0.5 * (a - c)) / den;
      const step = theta[pk + 1] - theta[pk];
      peakTheta = theta[pk] + off * step;
      peakDb = b - 0.25 * (a - c) * off;
    }
  }
  const half = peakDb - 3.0103;
  const cross = (i0: number, dir: number) => {
    for (let i = i0; i + dir >= 0 && i + dir < n; i += dir) {
      if (db[i + dir] < half) {
        const t = (db[i] - half) / (db[i] - db[i + dir]);
        return theta[i] + t * (theta[i + dir] - theta[i]);
      }
    }
    return NaN;
  };
  const lo = cross(pk, -1);
  const hi = cross(pk, 1);
  const hpbw = hi - lo;

  let a = pk;
  while (a > 0 && db[a - 1] <= db[a]) a--;
  let b = pk;
  while (b < n - 1 && db[b + 1] <= db[b]) b++;
  let sll = -Infinity;
  let sllTheta = NaN;
  for (let i = 1; i < n - 1; i++) {
    if (i >= a && i <= b) continue;
    if (db[i] >= db[i - 1] && db[i] >= db[i + 1] && db[i] - peakDb > sll) {
      sll = db[i] - peakDb;
      sllTheta = theta[i];
    }
  }
  return { peakIdx: pk, peakTheta, peakDb, hpbw, sllDb: sll, sllTheta, mainLo: theta[a], mainHi: theta[b] };
}

export interface GratingLobe {
  u: number;
  v: number;
  theta: number;
  phi: number;
  p: number;
  q: number;
}

/** Reciprocal-lattice points (excluding origin) within radius `rMax` of the origin. */
export function reciprocalPoints(g: Pick<Geometry, 'dx' | 'dy' | 'lattice'>, lambda: number, rMax = 3) {
  const { b1, b2 } = reciprocalVectors(g, lambda);
  const pts: { u: number; v: number; p: number; q: number }[] = [];
  const lim = 8;
  for (let p = -lim; p <= lim; p++) {
    for (let q = -lim; q <= lim; q++) {
      if (!p && !q) continue;
      const u = p * b1[0] + q * b2[0];
      const v = p * b1[1] + q * b2[1];
      if (Math.hypot(u, v) <= rMax) pts.push({ u, v, p, q });
    }
  }
  return pts;
}

/** Grating lobes in visible space for a beam steered to (θ0, φ0). */
export function gratingLobes(g: Pick<Geometry, 'dx' | 'dy' | 'lattice'>, lambda: number, theta0: number, phi0: number): GratingLobe[] {
  const { u: u0, v: v0 } = dirToUV(theta0, phi0);
  const out: GratingLobe[] = [];
  for (const pt of reciprocalPoints(g, lambda, 2.01)) {
    const u = u0 + pt.u;
    const v = v0 + pt.v;
    if (Math.hypot(u, v) <= 1) {
      const d = uvToDir(u, v);
      out.push({ u, v, theta: d.theta, phi: d.phi, p: pt.p, q: pt.q });
    }
  }
  return out;
}

/** Largest scan angle in the φ plane with no grating lobe in visible space. */
export function maxScanNoGratingLobe(g: Pick<Geometry, 'dx' | 'dy' | 'lattice'>, lambda: number, phiDeg: number) {
  if (gratingLobes(g, lambda, 0, phiDeg).length) return 0;
  let lo = 0;
  let hi = 90;
  if (!gratingLobes(g, lambda, 90, phiDeg).length) return 90;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (gratingLobes(g, lambda, mid, phiDeg).length) hi = mid;
    else lo = mid;
  }
  return lo;
}
