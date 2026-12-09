import type { AnalysisResult, Want } from '../../engine/analysis';
import type { ArrayConfig } from '../../engine/types';
import type { Store } from '../store';

export interface Tab {
  id: string;
  title: string;
  want: Want;
  /** Build static DOM once. */
  mount(host: HTMLElement, store: Store): void;
  /** Render a fresh result. */
  render(r: AnalysisResult, cfg: ArrayConfig): void;
  /** Re-sync inline controls after a config change (no new result yet). */
  sync?(cfg: ArrayConfig): void;
}
