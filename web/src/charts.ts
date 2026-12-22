/** Horizontal bar chart in plain SVG. One bar per scheme, direct value labels, hover tooltip, table view. */

export interface BarItem {
  id: string;
  label: string;
  slot: number;
  value: number | null;
  display: string;
  /** Shown instead of a bar when value is null. */
  missing?: string;
  tip: string;
}

export interface RefLine {
  value: number;
  label: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function barChart(host: HTMLElement, o: { title: string; sub: string; items: BarItem[]; refs?: RefLine[]; unit: string }) {
  const W = 540, labelW = 142, rightPad = 76, rowH = 40, barH = 20, top = 36;
  const plotW = W - labelW - rightPad;
  const vals = o.items.map((i) => i.value).filter((v): v is number => v !== null);
  const refMax = Math.max(0, ...(o.refs ?? []).map((r) => r.value));
  const max = Math.max(...vals, 0, refMax) * 1.04 || 1;
  const x = (v: number) => labelW + (v / max) * plotW;
  const H = top + o.items.length * rowH + 8;

  const refs = (o.refs ?? [])
    .map((r, i) => {
      const rx = x(r.value);
      const anchor = rx > W - rightPad - 20 ? 'end' : 'start';
      const tx = anchor === 'end' ? rx - 5 : rx + 5;
      return `<line class="ref" x1="${rx}" x2="${rx}" y1="${top - 6}" y2="${H - 6}"/><text class="reftxt" x="${tx}" y="${14 + i * 13}" text-anchor="${anchor}">${esc(r.label)}</text>`;
    })
    .join('');

  const rowsSvg = o.items
    .map((it, i) => {
      const y = top + i * rowH;
      const cy = y + rowH / 2;
      let body: string;
      if (it.value === null) {
        body = `<text class="miss" x="${labelW + 8}" y="${cy + 4}">${esc(it.missing ?? 'no data')}</text>`;
      } else {
        const w = Math.max(2, x(it.value) - labelW);
        // 4px rounded data end, flat at the baseline.
        const r = Math.min(4, w / 2);
        const d = `M${labelW},${cy - barH / 2} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${barH - 2 * r} a${r},${r} 0 0 1 -${r},${r} h-${w - r} z`;
        body = `<path d="${d}" style="fill:var(--series-${it.slot})"/><text class="val" x="${labelW + w + 8}" y="${cy + 4}">${esc(it.display)}</text>`;
      }
      return `<g class="row" data-i="${i}" tabindex="0" role="img" aria-label="${esc(it.label + ': ' + (it.value === null ? (it.missing ?? 'no data') : it.display))}">
        <rect class="hit" x="0" y="${y}" width="${W}" height="${rowH}"/>
        <text class="lab" x="0" y="${cy + 4}">${esc(it.label)}</text>${body}</g>`;
    })
    .join('');

  host.innerHTML = `
    <figure class="chart">
      <figcaption><h3>${esc(o.title)}</h3><p>${esc(o.sub)}</p></figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(o.title)}">
        <line class="axis" x1="${labelW}" x2="${labelW}" y1="${top - 6}" y2="${H - 6}"/>
        ${refs}${rowsSvg}
      </svg>
      <details class="tv"><summary>Table view</summary>
        <table><thead><tr><th>Scheme</th><th>${esc(o.unit)}</th></tr></thead><tbody>
        ${o.items.map((i) => `<tr><td>${esc(i.label)}</td><td>${i.value === null ? esc(i.missing ?? 'no data') : esc(i.display)}</td></tr>`).join('')}
        </tbody></table></details>
    </figure>`;

  const tip = document.getElementById('tip')!;
  const show = (i: number, ev: { clientX: number; clientY: number }) => {
    tip.innerHTML = o.items[i]!.tip;
    tip.hidden = false;
    const pad = 14;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.min(ev.clientX + pad, window.innerWidth - w - 8)}px`;
    tip.style.top = `${ev.clientY + pad}px`;
  };
  host.querySelectorAll<SVGGElement>('.row').forEach((g) => {
    const i = Number(g.dataset.i);
    g.addEventListener('mousemove', (e) => show(i, e));
    g.addEventListener('mouseleave', () => (tip.hidden = true));
    g.addEventListener('focus', () => {
      const b = g.getBoundingClientRect();
      show(i, { clientX: b.left + 160, clientY: b.top });
    });
    g.addEventListener('blur', () => (tip.hidden = true));
  });
}
