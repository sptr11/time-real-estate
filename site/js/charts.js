import { esc, evidenceShort, fmtDataYears, fmtJobs, fmtMoney } from './util.js';

// Phones get a narrower drawing, so the text stays readable when it is scaled to fit.
const isNarrow = () => window.innerWidth <= 640;

const SVG_NS = 'http://www.w3.org/2000/svg';

const showTip = (e, html) => {
  const tip = document.getElementById('chart-tip');
  if (!tip) return;
  tip.innerHTML = html;
  tip.hidden = false;
  const pad = 14;
  const tw = tip.offsetWidth || 200;
  const th = tip.offsetHeight || 60;
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + tw > window.innerWidth - 10) x = e.clientX - tw - pad;
  if (y + th > window.innerHeight - 10) y = e.clientY - th - pad;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
};

const hideTip = () => {
  const tip = document.getElementById('chart-tip');
  if (tip) tip.hidden = true;
};

const el = (tag, attrs = {}, parent = null) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) n.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(n);
  return n;
};

export function renderJobsScatter(container, captionEl, filteredJobs, selectedCode, onSelect) {
  container.innerHTML = '';
  const W = isNarrow() ? 350 : 680;
  const H = 290;
  const M = { l: isNarrow() ? 46 : 58, r: isNarrow() ? 10 : 20, t: 18, b: 36 };
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;

  const plottable = filteredJobs.filter((j) => j.jobs != null && j.jobs > 0 && j.mean_pay != null);
  const omitted = filteredJobs.length - plottable.length;

  if (captionEl) {
    captionEl.textContent = omitted > 0
      ? `Showing ${plottable.length} of ${filteredJobs.length} filtered jobs. ${omitted} job${omitted === 1 ? '' : 's'} with hourly-only or suppressed annual pay appear in the table below.`
      : `Showing all ${plottable.length} filtered jobs. Click any dot to open its tasks and studies.`;
  }

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Scatter plot of average annual pay versus number of jobs' });
  const xMin = Math.log10(200);
  const xMax = Math.log10(5200000);
  const yMin = 20000;
  const yMax = 520000;

  const sx = (v) => M.l + ((Math.log10(Math.max(200, v)) - xMin) / (xMax - xMin)) * pw;
  const sy = (v) => M.t + ph - ((Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * ph;

  // Gridlines & ticks
  const yTicks = [50000, 150000, 250000, 350000, 500000];
  for (const yt of yTicks) {
    const yy = sy(yt);
    el('line', { x1: M.l, y1: yy, x2: W - M.r, y2: yy, stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    const t = el('text', { x: M.l - 8, y: yy + 4, 'text-anchor': 'end', fill: 'var(--mute)', 'font-size': 11 }, svg);
    t.textContent = `$${yt / 1000}K`;
  }
  const xTicks = [
    [500, '500'],
    [5000, '5K'],
    [50000, '50K'],
    [500000, '500K'],
    [4000000, '4M'],
  ];
  for (const [xv, label] of xTicks) {
    const xx = sx(xv);
    el('line', { x1: xx, y1: M.t, x2: xx, y2: H - M.b, stroke: 'var(--line)', 'stroke-width': 1, 'stroke-dasharray': '2 3' }, svg);
    const t = el('text', { x: xx, y: H - M.b + 16, 'text-anchor': 'middle', fill: 'var(--mute)', 'font-size': 11 }, svg);
    t.textContent = label;
  }
  el('line', { x1: M.l, y1: H - M.b, x2: W - M.r, y2: H - M.b, stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);
  el('line', { x1: M.l, y1: M.t, x2: M.l, y2: H - M.b, stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);

  const axLabel = el('text', { x: M.l + pw / 2, y: H - 4, 'text-anchor': 'middle', fill: 'var(--mute)', 'font-size': 11, 'font-weight': 600 }, svg);
  axLabel.textContent = 'Number of employer jobs (log scale)';

  // Draw order: none -> thin -> measured -> selected ring
  const order = { none: 0, thin: 1, measured: 2 };
  const sorted = [...plottable].sort((a, b) => order[a.evidence] - order[b.evidence]);

  for (const j of sorted) {
    const cx = sx(j.jobs);
    const cy = sy(j.mean_pay);
    const isSel = j.code === selectedCode;
    const isMeas = j.evidence === 'measured';
    const isThin = j.evidence === 'thin';
    const r = isSel ? (isMeas ? 8 : isThin ? 7 : 5.5) : isMeas ? 6.5 : isThin ? 5.2 : 3.2;
    const fill = isMeas ? 'var(--ok-ink)' : isThin ? 'var(--warn-line)' : 'var(--mute)';
    const fillOpacity = isMeas ? 0.95 : isThin ? 0.92 : isSel ? 0.9 : 0.42;
    const stroke = isSel ? 'var(--act)' : isMeas || isThin ? 'var(--ink)' : 'none';
    const strokeWidth = isSel ? 2.5 : isMeas || isThin ? 1 : 0;

    const c = el(
      'circle',
      {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r,
        fill,
        'fill-opacity': fillOpacity,
        stroke,
        'stroke-width': strokeWidth,
        class: 'chart-dot',
        tabindex: isMeas || isThin || isSel ? '0' : null,
        role: 'button',
        'aria-label': `${j.title}, ${fmtJobs(j.jobs)} jobs, ${fmtMoney(j.mean_pay)}, ${evidenceShort(j.evidence)}`,
      },
      svg
    );
    const tipHtml = `<strong>${esc(j.title)}</strong><br>${fmtJobs(j.jobs)} jobs · ${fmtMoney(j.mean_pay)}<br>${evidenceShort(j.evidence)}${j.studies.length ? ` (${j.studies.length} stud${j.studies.length === 1 ? 'y' : 'ies'})` : ''}`;
    c.addEventListener('pointerenter', (e) => showTip(e, tipHtml));
    c.addEventListener('pointermove', (e) => showTip(e, tipHtml));
    c.addEventListener('pointerleave', hideTip);
    c.addEventListener('click', () => {
      hideTip();
      onSelect(j.code);
    });
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(j.code);
      }
    });
  }

  const sel = plottable.find((j) => j.code === selectedCode);
  if (sel) {
    const cx = sx(sel.jobs);
    const cy = sy(sel.mean_pay);
    const anchor = cx > W / 2 ? 'end' : 'start';
    const dx = anchor === 'end' ? -11 : 11;
    const text = sel.title.length > 28 ? sel.title.slice(0, 27) + '…' : sel.title;
    const lbl = el(
      'text',
      {
        x: (cx + dx).toFixed(1),
        y: Math.max(M.t + 12, cy - 6).toFixed(1),
        'text-anchor': anchor,
        fill: 'var(--ink)',
        'font-size': 11.5,
        'font-weight': 700,
        stroke: 'var(--bg)',
        'stroke-width': 3.5,
        'paint-order': 'stroke',
        'pointer-events': 'none',
      },
      svg
    );
    lbl.textContent = text;
  }

  container.appendChild(svg);
}

const METHOD_LANES = ['observed', 'system logs', 'random prompts', 'diary', 'survey', 'not stated'];
const METHOD_COLOR = {
  observed: '#1f7a4c',
  'system logs': '#2f6fdb',
  'random prompts': '#7a4bc2',
  diary: '#c97a16',
  survey: '#a8423f',
  'not stated': '#6e6c78',
};

export function renderStudiesTimeline(container, filteredStudies, selectedId, onSelect) {
  container.innerHTML = '';
  const W = isNarrow() ? 350 : 680;
  const H = 250;
  const M = { l: isNarrow() ? 100 : 108, r: isNarrow() ? 12 : 22, t: 24, b: 32 };
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Timeline of time studies by year and method' });
  const minY = 1954;
  const maxY = 2027;
  const sx = (y) => M.l + ((y - minY) / (maxY - minY)) * pw;
  const laneH = ph / METHOD_LANES.length;
  const sy = (method) => M.t + (METHOD_LANES.indexOf(method) + 0.5) * laneH;

  // Decade gridlines
  for (let yr = 1960; yr <= 2020; yr += isNarrow() ? 20 : 10) {
    const xx = sx(yr);
    el('line', { x1: xx, y1: M.t, x2: xx, y2: H - M.b, stroke: 'var(--line)', 'stroke-width': 1 }, svg);
    const t = el('text', { x: xx, y: H - M.b + 16, 'text-anchor': 'middle', fill: 'var(--mute)', 'font-size': 11 }, svg);
    t.textContent = String(yr);
  }

  // 2015 recency cutoff
  const x2015 = sx(2015);
  el('line', { x1: x2015, y1: M.t - 4, x2: x2015, y2: H - M.b, stroke: 'var(--act)', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }, svg);
  const cutLbl = el('text', { x: x2015 - 4, y: M.t - 8, 'text-anchor': 'end', fill: 'var(--act)', 'font-size': 10.5, 'font-weight': 700 }, svg);
  cutLbl.textContent = '2015 cutoff';

  // Horizontal lanes
  METHOD_LANES.forEach((m, idx) => {
    const yy = M.t + (idx + 0.5) * laneH;
    el('line', { x1: M.l, y1: yy, x2: W - M.r, y2: yy, stroke: 'var(--line)', 'stroke-width': 1, 'stroke-opacity': 0.55 }, svg);
    const t = el('text', { x: M.l - 10, y: yy + 4, 'text-anchor': 'end', fill: 'var(--ink)', 'font-size': 11.5, 'font-weight': 600 }, svg);
    t.textContent = m;
  });

  // Deterministic jitter for overlapping dots in the same lane
  const occupied = new Map();
  const placed = filteredStudies.map((s) => {
    const key = `${s.method}:${Math.round(s.plot_year / 2)}`;
    const count = occupied.get(key) || 0;
    occupied.set(key, count + 1);
    const jitter = count === 0 ? 0 : (count % 2 === 1 ? -1 : 1) * Math.ceil(count / 2) * 8;
    return { s, x: sx(s.plot_year), y: sy(s.method) + jitter };
  });

  // Draw range lines first
  for (const { s, x, y } of placed) {
    if (s.data_from != null && s.data_to != null && s.data_from !== s.data_to) {
      el(
        'line',
        {
          x1: sx(s.data_from).toFixed(1),
          y1: y.toFixed(1),
          x2: x.toFixed(1),
          y2: y.toFixed(1),
          stroke: METHOD_COLOR[s.method] || 'var(--ink)',
          'stroke-width': 3.5,
          'stroke-linecap': 'round',
          'stroke-opacity': 0.55,
        },
        svg
      );
    }
  }

  for (const { s, x, y } of placed) {
    const isSel = s.id === selectedId;
    const color = METHOD_COLOR[s.method] || '#6e6c78';
    const c = el(
      'circle',
      {
        cx: x.toFixed(1),
        cy: y.toFixed(1),
        r: isSel ? 8.2 : 6.4,
        fill: s.year_inferred ? 'var(--bg)' : color,
        stroke: isSel ? 'var(--act)' : s.year_inferred ? color : 'var(--bg)',
        'stroke-width': isSel ? 2.8 : s.year_inferred ? 2.2 : 1.5,
        'stroke-dasharray': s.year_inferred ? '3 2' : null,
        class: 'chart-dot',
        tabindex: '0',
        role: 'button',
        'aria-label': `${s.title}, ${fmtDataYears(s)}, ${s.method}, ${s.sample}`,
      },
      svg
    );
    const tipHtml = `<strong>${esc(s.title)}</strong><br>${esc(fmtDataYears(s))} · ${esc(s.method)}<br>${esc(s.sample)}${s.year_inferred ? '<br><em>Measurement year unstated; plotted at pub. year</em>' : ''}`;
    c.addEventListener('pointerenter', (e) => showTip(e, tipHtml));
    c.addEventListener('pointermove', (e) => showTip(e, tipHtml));
    c.addEventListener('pointerleave', hideTip);
    c.addEventListener('click', () => {
      hideTip();
      onSelect(s.id);
    });
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(s.id);
      }
    });
  }

  el('line', { x1: M.l, y1: H - M.b, x2: W - M.r, y2: H - M.b, stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);
  container.appendChild(svg);
}
