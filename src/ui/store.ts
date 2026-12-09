import { DEFAULT_CONFIG, type ArrayConfig } from '../engine/types';

const KEY = 'antenna-lab-config-v1';
type Listener = (cfg: ArrayConfig, changed: (keyof ArrayConfig)[]) => void;

/** Fill in any keys missing from an older or hand-edited config. */
export function normalize(raw: Partial<ArrayConfig>): ArrayConfig {
  const out = { ...DEFAULT_CONFIG } as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_CONFIG) as (keyof ArrayConfig)[]) {
    const v = raw[k];
    if (v !== undefined && typeof v === typeof DEFAULT_CONFIG[k]) out[k] = v;
  }
  return out as unknown as ArrayConfig;
}

export class Store {
  cfg: ArrayConfig;
  private listeners: Listener[] = [];
  private saveTimer = 0;

  constructor() {
    let saved: Partial<ArrayConfig> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    } catch {
      /* ignore */
    }
    this.cfg = normalize(saved);
  }

  subscribe(fn: Listener) {
    this.listeners.push(fn);
  }

  set(patch: Partial<ArrayConfig>) {
    const changed = (Object.keys(patch) as (keyof ArrayConfig)[]).filter((k) => patch[k] !== this.cfg[k]);
    if (!changed.length) return;
    this.cfg = { ...this.cfg, ...patch };
    this.emit(changed);
  }

  replace(cfg: Partial<ArrayConfig>) {
    this.cfg = normalize(cfg);
    this.emit(Object.keys(this.cfg) as (keyof ArrayConfig)[]);
  }

  private emit(changed: (keyof ArrayConfig)[]) {
    for (const l of this.listeners) l(this.cfg, changed);
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => localStorage.setItem(KEY, JSON.stringify(this.cfg)), 300);
  }
}
