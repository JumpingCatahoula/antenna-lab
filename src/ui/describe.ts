import { DESCRIPTIONS } from './descriptions';
import { lookupGlossary } from './glossary';
import { GROUPS, VIEW_FIELDS, type Field } from './schema';

/**
 * Click-or-focus definitions. Anything describable inside a source element (input
 * fields, metric cards, stat lists, table rows/headers, chart titles, inline
 * controls) shows its definition in a bar when selected.
 */

const FIELDS = new Map<string, Field>();
for (const g of GROUPS) for (const f of g.fields) FIELDS.set(f.key, f);
for (const f of Object.values(VIEW_FIELDS)) FIELDS.set(f.key, f);

/** Elements that can be selected for a description, nearest first. */
const SELECTOR = ['[data-desc]', '.field[data-key]', '.metric', '.kv', 'dt', 'dd', 'table.data th', 'table.data tbody tr', '.card > header h3', '.op'].join(',');

interface Entry {
  id: string; // identity, used to re-highlight after re-render
  title: string;
  text: string;
  extra?: string;
}

const textOf = (el: Element | null) => {
  if (!el) return '';
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll('.tag, button, .unit, input, select').forEach((x) => x.remove());
  return (c.textContent ?? '').replace(/\s+/g, ' ').trim();
};

function labelFor(el: HTMLElement): string {
  if (el.dataset.desc) return el.dataset.desc;
  if (el.matches('.metric')) return textOf(el.querySelector('.label'));
  if (el.matches('.kv')) return textOf(el.firstElementChild);
  if (el.tagName === 'DD') return textOf(el.previousElementSibling);
  if (el.tagName === 'TR') return textOf(el.firstElementChild);
  if (el.matches('.op')) return textOf(el.querySelector('label'));
  return textOf(el);
}

function resolve(el: HTMLElement): Entry | null {
  if (el.matches('.field[data-key]') && !el.dataset.desc) {
    const f = FIELDS.get(el.dataset.key!);
    if (!f) return null;
    const text = DESCRIPTIONS[f.key] ?? f.help;
    if (!text) return null;
    return { id: `field:${f.key}`, title: f.label + (f.unit ? ` (${f.unit})` : ''), text, extra: DESCRIPTIONS[f.key] && f.help ? f.help : undefined };
  }
  const label = labelFor(el);
  const text = lookupGlossary(label);
  return text ? { id: `label:${label}`, title: label.replace(/^Tab: (.*)$/, '$1 tab'), text } : null;
}

export interface DescribeOptions {
  /** Text shown when nothing is selected; omit to hide the bar until something is selected. */
  placeholder?: string;
}

export function attachDescriptions(sources: HTMLElement | HTMLElement[], bar: HTMLElement, opts: DescribeOptions = {}) {
  const list = Array.isArray(sources) ? sources : [sources];
  bar.classList.add('desc-bar');
  bar.setAttribute('aria-live', 'polite');
  let current: Entry | null = null;

  const highlight = () => {
    for (const src of list) {
      src.querySelectorAll('.desc-selected').forEach((x) => x.classList.remove('desc-selected'));
      if (!current) continue;
      for (const el of src.querySelectorAll<HTMLElement>(SELECTOR)) {
        if (el.closest('.desc-bar')) continue;
        const e = resolve(el);
        if (e && e.id === current.id) {
          // highlight the whole row for a table cell's row, the dt+dd pair, etc.
          el.classList.add('desc-selected');
          if (el.tagName === 'DT') el.nextElementSibling?.classList.add('desc-selected');
          return;
        }
      }
    }
  };

  const render = () => {
    if (!current) {
      if (opts.placeholder) {
        bar.hidden = false;
        bar.classList.add('empty');
        bar.textContent = opts.placeholder;
      } else bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.classList.remove('empty');
    const name = document.createElement('strong');
    name.textContent = current.title;
    const p = document.createElement('p');
    p.textContent = current.text;
    const kids: HTMLElement[] = [name, p];
    if (current.extra) {
      const x = document.createElement('p');
      x.className = 'muted';
      x.textContent = current.extra;
      kids.push(x);
    }
    if (!opts.placeholder) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'desc-close';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Close description');
      close.addEventListener('click', () => select(null));
      kids.unshift(close);
    }
    bar.replaceChildren(...kids);
  };

  const select = (e: Entry | null) => {
    current = e;
    render();
    highlight();
  };

  const pick = (ev: Event) => {
    const t = ev.target as Element;
    if (t.closest('.desc-bar')) return;
    // axis and colour-bar titles inside Plotly charts
    const axis = t.closest('.g-xtitle, .g-ytitle, .cbtitle');
    if (axis) {
      const label = (axis.textContent ?? '').replace(/\s+/g, ' ').trim();
      const text = lookupGlossary(`Axis: ${label}`) ?? lookupGlossary(label);
      if (text) select({ id: `axis:${label}`, title: `${label} (axis)`, text });
      return;
    }
    if (t.closest('.plot')) return;
    let el = t.closest(SELECTOR) as HTMLElement | null;
    // walk outwards until something has a definition (e.g. a td inside a described tr)
    while (el && list.some((s) => s.contains(el))) {
      const e = resolve(el);
      if (e) {
        select(e);
        const picked = el;
        // keep the selected item visible above a floating bar
        if (bar.classList.contains('floating'))
          requestAnimationFrame(() => {
            const r = picked.getBoundingClientRect();
            const b = bar.getBoundingClientRect();
            const scroller = document.querySelector('.main');
            if (scroller && r.bottom > b.top - 8) scroller.scrollBy({ top: r.bottom - b.top + 16, behavior: 'smooth' });
          });
        return;
      }
      el = el.parentElement?.closest(SELECTOR) as HTMLElement | null;
    }
  };

  let raf = 0;
  const obs = new MutationObserver(() => {
    if (!current || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      obs.disconnect();
      highlight();
      for (const s of list) obs.observe(s, { childList: true, subtree: true });
    });
  });
  const onLabel = (ev: Event) => {
    const { label, title } = (ev as CustomEvent<{ label: string; title: string }>).detail;
    const text = lookupGlossary(label) ?? lookupGlossary(title);
    if (text) select({ id: `label:${label}`, title, text });
  };
  for (const s of list) {
    s.addEventListener('describe-label', onLabel);
    s.addEventListener('pointerdown', pick);
    s.addEventListener('focusin', pick);
    obs.observe(s, { childList: true, subtree: true });
  }
  render();
  return { select };
}
