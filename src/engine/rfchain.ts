import type { Architecture, ArrayConfig } from './types';
import { db10, lin10, T0 } from './units';

export interface Stage {
  name: string;
  gainDb: number;
  nfDb: number;
}

export interface CascadeRow extends Stage {
  cumGainDb: number;
  cumNfDb: number;
}

/** Friis cascade. */
export function cascade(stages: Stage[]) {
  let F = 1;
  let G = 1;
  const rows: CascadeRow[] = [];
  for (const s of stages) {
    F += (lin10(s.nfDb) - 1) / G;
    G *= lin10(s.gainDb);
    rows.push({ ...s, cumGainDb: db10(G), cumNfDb: db10(F) });
  }
  return { nfDb: db10(F), gainDb: db10(G), rows };
}

/** ADC as an equivalent noise stage: NF = P_FS − SNR − 10log(fs) + 174 dB (complex sampling at fs). */
export function adcNoiseFigure(cfg: Pick<ArrayConfig, 'adcFsDbm' | 'adcEnob' | 'adcFsMsps'>) {
  const snr = 6.02 * cfg.adcEnob + 1.76;
  const density = cfg.adcFsDbm - snr - db10(cfg.adcFsMsps * 1e6);
  return density + 174;
}

export const adcSnrDb = (bits: number) => 6.02 * bits + 1.76;

/**
 * Receive line-up per element channel. A coherent N:1 combiner adds the signals in
 * voltage and the uncorrelated noise in power, so in the equivalent single-channel
 * cascade it contributes only its excess loss; array gain lives in the antenna gain.
 */
export function rxStages(cfg: ArrayConfig, arch: Architecture): Stage[] {
  const loss = (name: string, db: number): Stage => ({ name, gainDb: -db, nfDb: db });
  const st: Stage[] = [];
  if (cfg.elementLossDb > 0) st.push(loss('Radiator loss', cfg.elementLossDb));
  if (cfg.preLnaLossDb > 0) st.push(loss('T/R switch / limiter', cfg.preLnaLossDb));
  st.push({ name: 'LNA', gainDb: cfg.lnaGainDb, nfDb: cfg.lnaNfDb });
  if (arch !== 'digital') {
    st.push(loss(cfg.elemSteer === 'ttd' ? 'TTD + attenuator' : 'Phase shifter + attenuator', cfg.psLossDb));
    st.push(loss(arch === 'analog' ? 'N:1 combiner (excess)' : 'Subarray combiner (excess)', cfg.combExcessDb));
  }
  st.push({ name: 'Receiver / downconverter', gainDb: cfg.rxGainDb, nfDb: cfg.rxNfDb });
  st.push({ name: 'ADC', gainDb: 0, nfDb: adcNoiseFigure(cfg) });
  return st;
}

export interface RxResult {
  stages: CascadeRow[];
  nfDb: number;
  teK: number;
  tsysK: number;
  gtDbK: number;
  noiseFloorDbm: number; // per channel, input-referred, in the signal bandwidth
  fullScaleInDbm: number; // per channel input that drives the ADC to full scale
  channelDrDb: number;
  arrayDrGainDb: number; // processing gain from uncorrelated ADC noise/spurs
  adcChannels: number;
}

export function rxSystem(cfg: ArrayConfig, arch: Architecture, dirDbi: number, nElem: number, nSub: number): RxResult {
  const c = cascade(rxStages(cfg, arch));
  const teK = T0 * (lin10(c.nfDb) - 1);
  const tsysK = cfg.tAntK + teK;
  const gtDbK = dirDbi - db10(tsysK);
  const bwHz = cfg.bwMHz * 1e6;
  const noiseFloorDbm = db10(1.380649e-23 * tsysK * bwHz) + 30;
  const gainToAdc = c.rows.length > 1 ? c.rows[c.rows.length - 2].cumGainDb : 0;
  // With an RF combiner the coherent signal at the ADC is boosted by the number of combined elements.
  const combined = arch === 'analog' ? nElem : arch === 'subarray' ? nElem / Math.max(1, nSub) : 1;
  const fullScaleInDbm = cfg.adcFsDbm - gainToAdc - db10(combined);
  const adcChannels = arch === 'analog' ? 1 : arch === 'subarray' ? nSub : nElem;
  return {
    stages: c.rows,
    nfDb: c.nfDb,
    teK,
    tsysK,
    gtDbK,
    noiseFloorDbm,
    fullScaleInDbm,
    channelDrDb: fullScaleInDbm - noiseFloorDbm,
    arrayDrGainDb: db10(adcChannels),
    adcChannels,
  };
}

export interface TxResult {
  pePerElementDbm: number;
  totalRfDbm: number;
  radiatedDbm: number;
  eirpDbm: number;
  eirpDbw: number;
}

/**
 * Transmit EIRP. With a taper on transmit, each PA's output scales with a_n², so the total
 * delivered power is Pe·Σa_n². EIRP = P_radiated · D(θ0).
 */
export function txSystem(cfg: ArrayConfig, sumA2: number, dirDbi: number): TxResult {
  const pe = cfg.paPsatDbm - cfg.paBackoffDb;
  const total = pe + db10(Math.max(sumA2, 1e-12));
  const radiated = total - cfg.txPostLossDb - cfg.elementLossDb;
  const eirp = radiated + dirDbi;
  return { pePerElementDbm: pe, totalRfDbm: total, radiatedDbm: radiated, eirpDbm: eirp, eirpDbw: eirp - 30 };
}
