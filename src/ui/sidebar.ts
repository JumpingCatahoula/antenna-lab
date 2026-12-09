import type { ArrayConfig } from '../engine/types';
import { GROUPS, type Field } from './schema';
import type { Store } from './store';

export interface FieldView {
  el: HTMLElement;
  sync(cfg: ArrayConfig): void;
}

let uid = 0;

/** One labelled control bound to a config key. */
export function renderField(f: Field, store: Store, compact = false): FieldView {
  const row = document.createElement('div');
  row.className = compact ? 'field compact' : 'field';
  const id = `f-${f.key}-${uid++}`;
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = f.label;
  if (f.help) label.title = f.help;
  let input: HTMLInputElement | HTMLSelectElement;

  if (f.type === 'select') {
    const sel = document.createElement('select');
    for (const [v, t] of f.options ?? []) sel.add(new Option(t, v));
    sel.addEventListener('change', () => store.set({ [f.key]: sel.value } as Partial<ArrayConfig>));
    input = sel;
  } else if (f.type === 'bool') {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.addEventListener('change', () => store.set({ [f.key]: cb.checked } as Partial<ArrayConfig>));
    input = cb;
    row.classList.add('bool');
  } else {
    const inp = document.createElement('input');
    inp.type = f.type === 'number' ? 'number' : 'text';
    if (f.min !== undefined) inp.min = String(f.min);
    if (f.max !== undefined) inp.max = String(f.max);
    if (f.step !== undefined) inp.step = String(f.step);
    const commit = () => {
      if (f.type !== 'number') return store.set({ [f.key]: inp.value } as Partial<ArrayConfig>);
      let v = parseFloat(inp.value);
      if (!Number.isFinite(v)) return;
      if (f.min !== undefined) v = Math.max(f.min, v);
      if (f.max !== undefined) v = Math.min(f.max, v);
      store.set({ [f.key]: v } as Partial<ArrayConfig>);
    };
    inp.addEventListener('input', commit);
    inp.addEventListener('change', () => {
      commit();
      inp.value = String(store.cfg[f.key]);
    });
    input = inp;
  }
  input.id = id;
  const ctrl = document.createElement('div');
  ctrl.className = 'ctrl';
  ctrl.append(input);
  if (f.unit) {
    const u = document.createElement('span');
    u.className = 'unit';
    u.textContent = f.unit;
    ctrl.append(u);
  }
  if (f.type === 'bool') row.append(input, label);
  else row.append(label, ctrl);
  const hint = document.createElement('div');
  hint.className = 'hint';
  if (f.hint) row.append(hint);

  return {
    el: row,
    sync(cfg) {
      const v = cfg[f.key];
      row.hidden = f.show ? !f.show(cfg) : false;
      if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = Boolean(v);
      else if (document.activeElement !== input) input.value = String(v);
      if (f.hint) hint.textContent = f.hint(cfg);
    },
  };
}

export function buildSidebar(host: HTMLElement, store: Store) {
  const views: FieldView[] = [];
  for (const g of GROUPS) {
    const det = document.createElement('details');
    det.open = Boolean(g.open);
    det.className = 'group';
    const sum = document.createElement('summary');
    sum.textContent = g.title;
    det.append(sum);
    for (const f of g.fields) {
      const v = renderField(f, store);
      views.push(v);
      det.append(v.el);
    }
    host.append(det);
  }
  const sync = (cfg: ArrayConfig) => views.forEach((v) => v.sync(cfg));
  sync(store.cfg);
  store.subscribe(sync);
}
