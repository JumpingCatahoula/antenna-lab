import { polarizationPorts } from './element';
import type { Architecture, ArrayConfig } from './types';

export interface PowerResult {
  rxW: { lna: number; ps: number; rx: number; adc: number; dbf: number; total: number };
  txW: { pa: number; total: number };
  adcCount: number; // number of I/Q converter pairs (channels)
  dataRateGbps: number;
  maxBeams: number;
  ports: number;
}

/** DC power, converter count and data-rate estimate for one architecture. */
export function powerBudget(cfg: ArrayConfig, arch: Architecture, nElem: number, nSub: number): PowerResult {
  const ports = polarizationPorts(cfg);
  const chPerPort = arch === 'analog' ? 1 : arch === 'subarray' ? nSub : nElem;
  const channels = chPerPort * ports;
  const fs = cfg.adcFsMsps * 1e6;
  const beams = arch === 'analog' ? 1 : Math.max(1, Math.round(cfg.nBeams));
  const lna = (nElem * ports * cfg.lnaMw) / 1000;
  const ps = arch === 'digital' ? 0 : (nElem * ports * cfg.psMw) / 1000;
  const rx = (channels * cfg.rxChainMw) / 1000;
  // Walden: P = FOM · 2^ENOB · fs, two converters (I and Q) per channel
  const adc = channels * 2 * cfg.adcFomFj * 1e-15 * 2 ** cfg.adcEnob * fs;
  // Digital beamformer: one complex MAC per channel per sample per beam
  const dbf = arch === 'analog' ? 0 : channels * fs * beams * cfg.macPj * 1e-12;
  const peW = 10 ** ((cfg.paPsatDbm - cfg.paBackoffDb) / 10) / 1000;
  const duty = cfg.linkMode === 'radar' ? cfg.dutyPct / 100 : 1;
  const pa = (nElem * ports * peW * duty) / Math.max(0.01, cfg.paPaePct / 100);
  return {
    rxW: { lna, ps, rx, adc, dbf, total: lna + ps + rx + adc + dbf },
    txW: { pa, total: pa },
    adcCount: channels,
    dataRateGbps: (channels * fs * cfg.adcBits * 2) / 1e9,
    maxBeams: arch === 'analog' ? ports : Infinity,
    ports,
  };
}
