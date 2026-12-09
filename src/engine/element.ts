import { DEG } from './units';
import type { ArrayConfig } from './types';

/**
 * Embedded element model over a ground plane (no back radiation).
 *
 * Power pattern cos^q(θ), where q blends between the E-plane exponent qE and the
 * H-plane exponent qH with azimuth. A vertically polarised (y-directed) port has its
 * E-plane at φ = 90°; a horizontal (x-directed) port at φ = 0°.
 *
 * Polarisation (Ludwig-3 co/cross):
 *  - linear port: co = a_port, cross = co · 10^(-XPD/20)
 *  - circular port (V and H fed through an ideal 90° hybrid):
 *      co = (a_V + a_H)/2, cross = |a_V − a_H|/2 ⊕ XPD floor
 *    so CP cross-pol (axial ratio) degrades off boresight where the E- and H-plane
 *    patterns differ.
 */
export interface ElementPol {
  co: number;
  cross: number;
}

function linAmp(thetaRad: number, phiRad: number, qE: number, qH: number, vertical: boolean) {
  const c = Math.cos(thetaRad);
  if (c <= 0) return 0;
  const s2 = Math.sin(phiRad) ** 2;
  const q = vertical ? qE * s2 + qH * (1 - s2) : qE * (1 - s2) + qH * s2;
  return q === 0 ? 1 : c ** (q / 2);
}

export type PortKind = 'V' | 'H' | 'RHCP' | 'LHCP';

export function activePort(cfg: Pick<ArrayConfig, 'polarization' | 'port'>): PortKind {
  switch (cfg.polarization) {
    case 'dualLin':
      return cfg.port === 'B' ? 'H' : 'V';
    case 'dualCP':
      return cfg.port === 'B' ? 'LHCP' : 'RHCP';
    default:
      return cfg.polarization;
  }
}

export function polarizationPorts(cfg: Pick<ArrayConfig, 'polarization'>) {
  return cfg.polarization === 'dualLin' || cfg.polarization === 'dualCP' ? 2 : 1;
}

export function makeElement(cfg: Pick<ArrayConfig, 'qE' | 'qH' | 'xpdDb' | 'polarization' | 'port'>) {
  const port = activePort(cfg);
  const floor = 10 ** (-Math.abs(cfg.xpdDb) / 20);
  const { qE, qH } = cfg;
  return (thetaRad: number, phiRad: number): ElementPol => {
    if (port === 'V' || port === 'H') {
      const co = linAmp(thetaRad, phiRad, qE, qH, port === 'V');
      return { co, cross: co * floor };
    }
    const av = linAmp(thetaRad, phiRad, qE, qH, true);
    const ah = linAmp(thetaRad, phiRad, qE, qH, false);
    const co = (av + ah) / 2;
    const d = Math.abs(av - ah) / 2;
    return { co, cross: Math.hypot(d, co * floor) };
  };
}

export type ElementFn = ReturnType<typeof makeElement>;

/** Element directivity at boresight for a symmetric cos^q pattern: 2(q+1). */
export const cosqDirectivity = (q: number) => 2 * (q + 1);

export const elementAtDeg = (el: ElementFn, thetaDeg: number, phiDeg: number) =>
  el(thetaDeg * DEG, phiDeg * DEG);
