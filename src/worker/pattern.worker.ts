import { analyze, type Want } from '../engine/analysis';
import type { ArrayConfig } from '../engine/types';

self.onmessage = (e: MessageEvent<{ id: number; cfg: ArrayConfig; want: Want }>) => {
  const { id, cfg, want } = e.data;
  try {
    const result = analyze(cfg, want);
    (self as unknown as Worker).postMessage({ id, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
