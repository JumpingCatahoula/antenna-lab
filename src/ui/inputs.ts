import type { ArrayConfig } from '../engine/types';
import { DESCRIPTIONS } from './descriptions';
import { renderField, type FieldView } from './fields';
import { GROUPS, type Group } from './schema';
import type { Store } from './store';

/**
 * The Inputs area: one card per parameter group, laid out in a grid below the graphs.
 * Cards can be dragged by their grip (or moved with the arrow buttons), collapsed, and
 * widened to two columns. The arrangement persists in localStorage.
 */

const KEY = 'antenna-lab-cards-v1';

interface CardLayout {
  order: string[];
  collapsed: string[];
  wide: string[];
}

const DEFAULT_LAYOUT: CardLayout = {
  order: ['beamforming', 'geometry', 'element', 'taper', 'coupling', 'errors', 'rx', 'tx', 'dc', 'link'],
  collapsed: ['errors', 'tx', 'dc', 'link'],
  wide: ['rx'],
};

function loadLayout(): CardLayout {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CardLayout | null;
    if (raw && Array.isArray(raw.order)) {
      const known = GROUPS.map((g) => g.id);
      const order = raw.order.filter((id) => known.includes(id));
      for (const id of DEFAULT_LAYOUT.order) if (!order.includes(id)) order.push(id);
      for (const id of known) if (!order.includes(id)) order.push(id);
      return { order, collapsed: raw.collapsed ?? [], wide: raw.wide ?? [] };
    }
  } catch {
    /* ignore */
  }
  return structuredClone(DEFAULT_LAYOUT);
}

/** Short "label value unit" summary of the first visible fields, shown when collapsed. */
function summary(g: Group, cfg: ArrayConfig) {
  const parts: string[] = [];
  for (const f of g.fields) {
    if (f.show && !f.show(cfg)) continue;
    const v = cfg[f.key];
    let text: string;
    if (f.type === 'bool') {
      if (!v) continue;
      text = f.label;
    } else if (f.type === 'select') {
      text = f.options?.find(([o]) => o === v)?.[1] ?? String(v);
    } else {
      text = `${f.label} ${typeof v === 'number' ? +v.toPrecision(5) : v}${f.unit ? ` ${f.unit}` : ''}`;
    }
    parts.push(text);
    if (parts.length >= 3) break;
  }
  return parts.join(' · ');
}

function iconButton(label: string, text: string, cls = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `icon-btn ${cls}`;
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  return b;
}

export function buildInputCards(host: HTMLElement, store: Store) {
  let layout = loadLayout();
  const save = () => localStorage.setItem(KEY, JSON.stringify(layout));

  // toolbar
  const bar = document.createElement('div');
  bar.className = 'inputs-bar';
  const h = document.createElement('h2');
  h.textContent = 'Inputs';
  const tip = document.createElement('span');
  tip.className = 'inputs-tip';
  tip.textContent = 'Drag a card by its ⠿ grip to rearrange · ⇔ toggles double width';
  const spacer = document.createElement('span');
  spacer.style.flex = '1';
  const mk = (t: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghost small';
    b.textContent = t;
    return b;
  };
  const expandAll = mk('Expand all');
  const collapseAll = mk('Collapse all');
  const resetLayout = mk('Reset layout');
  const toTop = mk('↑ Graphs');
  bar.append(h, tip, spacer, expandAll, collapseAll, resetLayout, toTop);
  host.append(bar);

  const grid = document.createElement('div');
  grid.className = 'inputs-grid';
  host.append(grid);

  interface CardRef {
    id: string;
    el: HTMLElement;
    group: Group;
    views: FieldView[];
    sum: HTMLElement;
    collapseBtn: HTMLButtonElement;
    wideBtn: HTMLButtonElement;
  }
  const cards = new Map<string, CardRef>();

  const applyState = (c: CardRef) => {
    const col = layout.collapsed.includes(c.id);
    const wide = layout.wide.includes(c.id);
    c.el.classList.toggle('collapsed', col);
    c.el.classList.toggle('wide', wide);
    c.collapseBtn.textContent = col ? '▸' : '▾';
    c.collapseBtn.setAttribute('aria-expanded', String(!col));
    c.collapseBtn.title = col ? `Expand ${c.group.title}` : `Collapse ${c.group.title}`;
    c.wideBtn.setAttribute('aria-pressed', String(wide));
  };

  const persistOrder = () => {
    layout.order = Array.from(grid.children).map((el) => (el as HTMLElement).dataset.id!);
    save();
  };

  for (const g of GROUPS) {
    const el = document.createElement('section');
    el.className = 'card input-card';
    el.dataset.id = g.id;
    const head = document.createElement('header');
    const grip = iconButton(`Drag to move ${g.title}`, '⠿', 'grip');
    const titleWrap = document.createElement('div');
    titleWrap.className = 'title-wrap';
    const title = document.createElement('h3');
    title.textContent = g.title;
    const sum = document.createElement('div');
    sum.className = 'card-summary';
    titleWrap.append(title, sum);
    const left = iconButton(`Move ${g.title} earlier`, '◂');
    const right = iconButton(`Move ${g.title} later`, '▸', 'move-later');
    const wideBtn = iconButton(`Double width for ${g.title}`, '⇔');
    const collapseBtn = iconButton(`Collapse ${g.title}`, '▾');
    head.append(grip, titleWrap, left, right, wideBtn, collapseBtn);
    const body = document.createElement('div');
    body.className = 'card-fields';
    const views = g.fields.map((f) => renderField(f, store));
    views.forEach((v) => body.append(v.el));
    // definition of the selected parameter, at the bottom of the card
    const help = document.createElement('footer');
    help.className = 'card-help';
    help.setAttribute('aria-live', 'polite');
    const showHelp = (key: string | null) => {
      body.querySelectorAll('.field.selected').forEach((r) => r.classList.remove('selected'));
      const f = key ? g.fields.find((x) => x.key === key) : undefined;
      if (!f) {
        help.classList.add('empty');
        help.textContent = 'Select a parameter to see its definition.';
        return;
      }
      body.querySelector(`.field[data-key="${key}"]`)?.classList.add('selected');
      help.classList.remove('empty');
      const name = document.createElement('strong');
      name.textContent = f.label + (f.unit ? ` (${f.unit})` : '');
      const text = document.createElement('p');
      text.textContent = DESCRIPTIONS[f.key] ?? f.help ?? '';
      help.replaceChildren(name, text);
      if (DESCRIPTIONS[f.key] && f.help) {
        const extra = document.createElement('p');
        extra.className = 'muted';
        extra.textContent = f.help;
        help.append(extra);
      }
    };
    const pick = (e: Event) => {
      const row = (e.target as Element).closest('.field') as HTMLElement | null;
      if (row?.dataset.key) showHelp(row.dataset.key);
    };
    body.addEventListener('focusin', pick);
    body.addEventListener('pointerdown', pick);
    showHelp(null);
    el.append(head, body, help);
    const ref: CardRef = { id: g.id, el, group: g, views, sum, collapseBtn, wideBtn };
    cards.set(g.id, ref);

    collapseBtn.addEventListener('click', () => {
      layout.collapsed = layout.collapsed.includes(g.id) ? layout.collapsed.filter((x) => x !== g.id) : [...layout.collapsed, g.id];
      applyState(ref);
      save();
    });
    title.addEventListener('dblclick', () => collapseBtn.click());
    wideBtn.addEventListener('click', () => {
      layout.wide = layout.wide.includes(g.id) ? layout.wide.filter((x) => x !== g.id) : [...layout.wide, g.id];
      applyState(ref);
      save();
    });
    left.addEventListener('click', () => {
      const prev = el.previousElementSibling;
      if (prev) grid.insertBefore(el, prev);
      persistOrder();
      left.focus();
    });
    right.addEventListener('click', () => {
      const next = el.nextElementSibling;
      if (next) grid.insertBefore(next, el);
      persistOrder();
      right.focus();
    });

    // Pointer-driven drag from the grip (works with mouse, pen and touch)
    grip.addEventListener('pointerdown', (e) => startDrag(e, el, grip));
  }

  function startDrag(e: PointerEvent, el: HTMLElement, grip: HTMLElement) {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {
      /* window listeners below still track the pointer */
    }
    const scroller = document.querySelector('.main') as HTMLElement;
    let lastX = e.clientX;
    let lastY = e.clientY;
    let moved = false;
    let raf = 0;
    const place = () => {
      // card under the pointer, ignoring the one being dragged
      const target = cardAt(lastX, lastY, el);
      if (!target) {
        const last = grid.lastElementChild as HTMLElement | null;
        if (last && last !== el && lastY > last.getBoundingClientRect().bottom) grid.append(el);
        return;
      }
      const r = target.getBoundingClientRect();
      const before = lastY < r.top + r.height * 0.25 || (lastY < r.bottom - r.height * 0.25 && lastX < r.left + r.width / 2);
      const ref = before ? target : target.nextElementSibling;
      if (ref !== el && el.nextElementSibling !== ref) grid.insertBefore(el, ref);
    };
    const tick = () => {
      // auto-scroll near the top/bottom of the scrolling area
      const r = scroller.getBoundingClientRect();
      const edge = 60;
      if (lastY < r.top + edge) scroller.scrollTop -= Math.ceil((r.top + edge - lastY) / 4);
      else if (lastY > r.bottom - edge) scroller.scrollTop += Math.ceil((lastY - (r.bottom - edge)) / 4);
      place();
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) {
        moved = true;
        el.classList.add('dragging');
        grid.classList.add('drag-active');
        document.body.classList.add('dragging-card');
        raf = requestAnimationFrame(tick);
      }
      if (moved) place();
    };
    const end = (ev: PointerEvent) => {
      cancelAnimationFrame(raf);
      if (moved) {
        lastX = ev.clientX;
        lastY = ev.clientY;
        place();
      }
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      el.classList.remove('dragging');
      grid.classList.remove('drag-active');
      document.body.classList.remove('dragging-card');
      if (moved) persistOrder();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function cardAt(x: number, y: number, skip: HTMLElement): HTMLElement | null {
    for (const c of grid.children) {
      if (c === skip) continue;
      const r = c.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return c as HTMLElement;
    }
    return null;
  }

  const arrange = () => {
    for (const id of layout.order) {
      const c = cards.get(id);
      if (c) grid.append(c.el);
    }
    cards.forEach(applyState);
  };
  arrange();

  expandAll.addEventListener('click', () => {
    layout.collapsed = [];
    cards.forEach(applyState);
    save();
  });
  collapseAll.addEventListener('click', () => {
    layout.collapsed = GROUPS.map((g) => g.id);
    cards.forEach(applyState);
    save();
  });
  resetLayout.addEventListener('click', () => {
    layout = structuredClone(DEFAULT_LAYOUT);
    arrange();
    save();
  });
  toTop.addEventListener('click', () => document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' }));

  const sync = (cfg: ArrayConfig) => {
    cards.forEach((c) => {
      c.views.forEach((v) => v.sync(cfg));
      c.sum.textContent = summary(c.group, cfg);
    });
  };
  sync(store.cfg);
  store.subscribe(sync);
}
