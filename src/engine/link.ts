import type { ArrayConfig } from './types';
import { C0, db10 } from './units';

export interface BudgetLine {
  label: string;
  value: number;
  unit: string;
  emphasis?: boolean;
}

export const fsplDb = (rangeM: number, fHz: number) => 20 * Math.log10((4 * Math.PI * rangeM * fHz) / C0);
const BOLTZ_DB = -228.6; // 10log10(k)

/** One-way communication budgets: receive (remote → us) and transmit (us → remote). */
export function commBudget(cfg: ArrayConfig, gtDbK: number, eirpDbw: number) {
  const f = cfg.fGHz * 1e9;
  const R = cfg.rangeKm * 1e3;
  const L = fsplDb(R, f);
  const rb = db10(cfg.dataRateMbps * 1e6);
  const bw = db10(cfg.bwMHz * 1e6);
  const rxCn0 = cfg.remoteEirpDbw - L - cfg.atmLossDb + gtDbK - BOLTZ_DB;
  const txCn0 = eirpDbw - L - cfg.atmLossDb + cfg.remoteGtDbK - BOLTZ_DB;
  const make = (dir: string, eirp: number, gt: number, cn0: number): BudgetLine[] => [
    { label: `${dir}: transmit EIRP`, value: eirp, unit: 'dBW' },
    { label: 'Free-space path loss', value: -L, unit: 'dB' },
    { label: 'Atmospheric / misc. loss', value: -cfg.atmLossDb, unit: 'dB' },
    { label: 'Receive G/T', value: gt, unit: 'dB/K' },
    { label: 'Boltzmann (−k)', value: -BOLTZ_DB, unit: 'dBW/K/Hz' },
    { label: 'C/N₀', value: cn0, unit: 'dB-Hz' },
    { label: 'C/N in bandwidth', value: cn0 - bw, unit: 'dB' },
    { label: 'Eb/N₀', value: cn0 - rb, unit: 'dB' },
    { label: 'Margin over required Eb/N₀', value: cn0 - rb - cfg.reqEbN0Db, unit: 'dB', emphasis: true },
  ];
  return {
    fsplDb: L,
    receive: make('Receive', cfg.remoteEirpDbw, gtDbK, rxCn0),
    transmit: make('Transmit', eirpDbw, cfg.remoteGtDbK, txCn0),
  };
}

/**
 * Monostatic radar: SNR = EIRP·G_r·λ²·σ·τ·N / ((4π)³ R⁴ k T_s L), coherent integration of N pulses.
 */
export function radarBudget(cfg: ArrayConfig, eirpDbw: number, rxDirDbi: number, tsysK: number) {
  const f = cfg.fGHz * 1e9;
  const lam = C0 / f;
  const R = cfg.rangeKm * 1e3;
  const constTerm = db10(lam ** 2) + db10(cfg.rcsM2) - db10((4 * Math.PI) ** 3);
  const rangeTerm = -40 * Math.log10(R);
  const noise = db10(1.380649e-23 * tsysK);
  const tau = db10(cfg.pulseUs * 1e-6);
  const nInt = db10(Math.max(1, cfg.nPulses));
  const snr = eirpDbw + rxDirDbi + constTerm + rangeTerm - noise + tau + nInt - cfg.radarLossDb;
  const rMax = R * 10 ** ((snr - cfg.reqSnrDb) / 40);
  const lines: BudgetLine[] = [
    { label: 'Transmit EIRP', value: eirpDbw, unit: 'dBW' },
    { label: 'Receive directivity', value: rxDirDbi, unit: 'dBi' },
    { label: 'λ²σ/(4π)³', value: constTerm, unit: 'dB' },
    { label: '1/R⁴', value: rangeTerm, unit: 'dB' },
    { label: '−kT_sys', value: -noise, unit: 'dB' },
    { label: 'Pulse width τ', value: tau, unit: 'dBs' },
    { label: `Coherent integration (${cfg.nPulses} pulses)`, value: nInt, unit: 'dB' },
    { label: 'Radar losses', value: -cfg.radarLossDb, unit: 'dB' },
    { label: 'Single-target SNR', value: snr, unit: 'dB', emphasis: true },
    { label: 'Margin over required SNR', value: snr - cfg.reqSnrDb, unit: 'dB', emphasis: true },
    { label: 'Detection range at required SNR', value: rMax / 1e3, unit: 'km', emphasis: true },
  ];
  return { snrDb: snr, rMaxKm: rMax / 1e3, lines };
}
