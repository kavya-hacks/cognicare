// Hand-made SVG charts (no chart library needed).
import { esc } from './ui.js';

export function lineChart(series, { baseline, threshold = 20, height = 220, color = 'var(--teal)' } = {}) {
  const W = 640, H = height, P = { l: 36, r: 14, t: 16, b: 30 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const x = (i) => P.l + (series.length === 1 ? iw / 2 : (i / (series.length - 1)) * iw);
  const y = (v) => P.t + ih - (v / 100) * ih;
  const pts = series.map((d, i) => (d.avg == null ? null : [x(i), y(d.avg), d]));
  const segs = []; let cur = [];
  for (const p of pts) { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } }
  if (cur.length) segs.push(cur);
  const path = (seg) => seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const area = (seg) => `${path(seg)}L${seg.at(-1)[0]},${P.t + ih}L${seg[0][0]},${P.t + ih}Z`;
  const grid = [0, 25, 50, 75, 100].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${v}</text>`).join('');
  const labels = series.map((d, i) => (i % 2 === series.length % 2 ? '' : `<text x="${x(i)}" y="${H - 8}" class="axis" text-anchor="middle">${new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</text>`)).join('');
  let base = '';
  if (baseline) {
    const lim = baseline * (1 - threshold / 100);
    base = `<rect x="${P.l}" y="${y(lim)}" width="${iw}" height="${y(0) - y(lim)}" class="danger-zone"/>
      <line x1="${P.l}" x2="${W - P.r}" y1="${y(baseline)}" y2="${y(baseline)}" class="baseline"/>
      <text x="${W - P.r - 4}" y="${y(baseline) - 6}" class="axis base-label" text-anchor="end">usual level ${baseline}%</text>
      <text x="${P.l + 6}" y="${y(lim) + 14}" class="axis danger-label">alert zone (&gt;${threshold}% drop)</text>`;
  }
  const dots = pts.filter(Boolean).map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" class="dot"><title>${esc(p[2].date)}: ${p[2].avg}% (${p[2].count} games)</title></circle>`).join('');
  return `<svg class="chart line-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily average score chart" style="--c:${color}">
    <defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    ${grid}${base}${labels}
    <g class="series">${segs.map((s) => `<path d="${area(s)}" fill="url(#lg)"/><path d="${path(s)}" class="line"/>`).join('')}${dots}</g>
  </svg>`;
}

export function barChart(items, { height = 200, max } = {}) {
  const W = 640, H = height, P = { l: 10, r: 10, t: 24, b: 44 };
  const m = max || Math.max(1, ...items.map((d) => d.value));
  const bw = (W - P.l - P.r) / items.length;
  return `<svg class="chart bar-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">
    ${items.map((d, i) => {
      const h = ((H - P.t - P.b) * d.value) / m;
      const x = P.l + i * bw + bw * 0.18, w = bw * 0.64, y = H - P.b - h;
      return `<g class="bar" style="--i:${i}"><rect x="${x}" y="${y}" width="${w}" height="${Math.max(h, 2)}" rx="10" fill="${d.color || 'var(--teal)'}"/>
        <text x="${x + w / 2}" y="${y - 7}" text-anchor="middle" class="bar-val">${d.label2 ?? d.value}</text>
        <text x="${x + w / 2}" y="${H - P.b + 20}" text-anchor="middle" class="axis big">${d.icon || ''}</text>
        <text x="${x + w / 2}" y="${H - 6}" text-anchor="middle" class="axis">${esc(d.label)}</text></g>`;
    }).join('')}
  </svg>`;
}

export function ring(value, { size = 120, stroke = 12, color = 'var(--teal)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" class="ring-fg" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${c}" style="--target:${c * (1 - v / 100)}"/></svg>
    <div class="ring-label"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
}
