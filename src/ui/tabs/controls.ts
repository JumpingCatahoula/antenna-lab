import type { ArrayConfig } from '../../engine/types';
import { VIEW_FIELDS } from '../schema';
import { renderField, type FieldView } from '../fields';
import type { Store } from '../store';

/** A row of inline view controls above a chart (same renderer as the input cards). */
export function controlBar(host: HTMLElement, store: Store, keys: string[]) {
  const bar = document.createElement('div');
  bar.className = 'view-controls';
  const views: FieldView[] = keys.map((k) => renderField(VIEW_FIELDS[k], store, true));
  views.forEach((v) => bar.append(v.el));
  host.append(bar);
  return {
    bar,
    sync(cfg: ArrayConfig) {
      views.forEach((v) => v.sync(cfg));
    },
  };
}
