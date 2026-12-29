import { loadCoreData, loadTasksForJob } from './data.js';
import {
  $,
  copyLink,
  esc,
  evidenceLabel,
  evidenceShort,
  fmtDataYears,
  fmtHours,
  fmtJobs,
  fmtJobsExact,
  fmtMoney,
  fmtPct,
  initTheme,
  onetLink,
  renderStudyBars,
} from './util.js';

initTheme();

const COLORS = ['c', 'a', 'b', 'd', 'e', 'line'];

let data = null;
let rank = [];
let totalHours = 0;
let totalPeople = 0;
let homeShare = 0;
let measuredGroups = 0;
let measuredJobs = 0;
let layer = 'size';
let view = 'map';
let showGuesses = true;
let openSlug = null;
let selectedJobCode = null;
let fromRect = null;
let lastWidth = 0;
let taskRenderSeq = 0;

const small = () => $('map').clientWidth < 520;
const minorGroups = () => rank.filter((g) => g.weekly_hours / totalHours < 0.025);

const squarify = (items, x, y, w, h) => {
  const out = [];
  const tot = items.reduce((s, i) => s + i.v, 0);
  if (tot <= 0 || w <= 0 || h <= 0) return out;
  const q = [...items]
    .sort((a, b) => b.v - a.v)
    .map((i) => ({ i, a: (i.v / tot) * w * h }));
  const worst = (r, s) => {
    const t = r.reduce((n, c) => n + c.a, 0);
    return Math.max(...r.map((c) => Math.max((s * s * c.a) / (t * t), (t * t) / (s * s * c.a))));
  };
  while (q.length) {
    const s = Math.min(w, h);
    const r = [q.shift()];
    while (q.length && worst([...r, q[0]], s) <= worst(r, s)) r.push(q.shift());
    const t = r.reduce((n, c) => n + c.a, 0);
    const d = t / s;
    let o = 0;
    for (const c of r) {
      const l = c.a / d;
      out.push(w >= h ? { i: c.i, x, y: y + o, w: d, h: l } : { i: c.i, x: x + o, y, w: l, h: d });
      o += l;
    }
    if (w >= h) {
      x += d;
      w -= d;
    } else {
      y += d;
      h -= d;
    }
  }
  return out;
};

const boxHTML = (r, o) => {
  const gap = 2;
  const w = Math.max(1, r.w - gap);
  const h = Math.max(1, r.h - gap);
  const sizeClass = w > 210 && h > 120 ? 'big' : w < 118 || h < 52 ? 'sm' : '';
  const longest = Math.max(...o.t.split(' ').map((x) => x.length)) * (sizeClass === 'big' ? 11.5 : sizeClass === 'sm' ? 7 : 8.7);
  const per = sizeClass === 'sm' ? 7.4 : sizeClass === 'big' ? 10.5 : 8.2;
  const lines = Math.ceil((o.t.length * per) / Math.max(1, w - 14));
  const lh = sizeClass === 'big' ? 24 : 18;
  const fit = longest < w - 9 && lines * lh + 8 < h;
  const sub = o.s && fit && (lines + Math.ceil((o.s.length * 7.2) / Math.max(1, w - 14))) * lh + 14 < h;
  const style = `left:${r.x}px;top:${r.y}px;width:${w}px;height:${h}px;--k:var(--${o.k})`;
  const label = esc(o.t + (o.s ? `, ${o.s}` : ''));
  const inner = fit ? `<span>${esc(o.t)}${sub ? `<i>${esc(o.s)}</i>` : ''}</span>` : '';
  const cls = ['p', sizeClass, o.blank ? 'blank' : o.thin ? 'thin' : '', o.hi ? 'highlight-job' : '']
    .filter(Boolean)
    .join(' ');
  if (o.id) {
    return `<button type="button" class="${cls}" data-id="${esc(o.id)}" aria-label="${label}" title="${label}" style="${style}">${inner}</button>`;
  }
  if (o.jobCode) {
    return `<a class="${cls}" href="./explore.html?tab=jobs&job=${encodeURIComponent(o.jobCode)}" aria-label="${label}" title="${label}" style="${style}">${inner}</a>`;
  }
  return `<div class="${cls}" title="${label}" style="${style}">${inner}</div>`;
};

const groupCell = (g) => {
  const o = { id: g.slug, t: g.name, k: g.kind };
  if (layer === 'known') {
    o.blank = g.evidence === 'none';
    o.thin = g.evidence === 'thin';
    o.s = o.blank ? '' : evidenceLabel(g.evidence);
  } else {
    o.s = `${fmtHours(g.weekly_hours)} hours`;
  }
  return o;
};

const drawMap = (anim = false) => {
  const m = $('map');
  const W = m.clientWidth;
  const H = m.clientHeight;
  if (!W || !H || !data) return;
  let html = '';
  const gOpen = openSlug && openSlug !== 'smaller' ? data.groupBySlug.get(openSlug) : null;

  if (gOpen) {
    const topSum = gOpen.top_jobs.reduce((s, j) => s + j.jobs, 0);
    const restJobs = Math.max(0, gOpen.jobs - topSum);
    const groupJobCount = data.jobs.filter((j) => j.group === gOpen.code).length;
    const otherCount = Math.max(0, groupJobCount - gOpen.top_jobs.length);
    const items = gOpen.top_jobs.map((j) => ({
      v: j.jobs,
      t: j.title,
      s: `${fmtJobs(j.jobs)} jobs`,
      jobCode: j.code,
      hi: j.code === selectedJobCode,
    }));
    if (restJobs > 0) {
      items.push({
        v: restJobs,
        t: `All other ${otherCount} jobs in this group`,
        s: `${fmtJobs(restJobs)} jobs`,
        k: 'line',
      });
    }
    html = squarify(items, 0, 0, W, H)
      .map((r) => boxHTML(r, { t: r.i.t, s: r.i.s, k: r.i.k || gOpen.kind, jobCode: r.i.jobCode, hi: r.i.hi }))
      .join('');
  } else if (openSlug === 'smaller') {
    const mi = minorGroups().map((g) => ({ g, v: g.weekly_hours }));
    html = squarify(mi, 0, 0, W, H)
      .map((r) => boxHTML(r, groupCell(r.i.g)))
      .join('');
  } else if (small()) {
    const mi = minorGroups();
    const miSet = new Set(mi.map((g) => g.code));
    const miHours = mi.reduce((s, g) => s + g.weekly_hours, 0);
    const items = [
      ...rank.filter((g) => !miSet.has(g.code)).map((g) => ({ g, v: g.weekly_hours })),
      { smaller: true, v: miHours },
    ];
    html = squarify(items, 0, 0, W, H)
      .map((r) =>
        r.i.smaller
          ? boxHTML(r, {
              id: 'smaller',
              t: `${mi.length} smaller groups`,
              s: layer === 'size' ? `${fmtHours(miHours)} hours` : 'Tap to open',
              k: 'line',
            })
          : boxHTML(r, groupCell(r.i.g))
      )
      .join('');
  } else {
    const kindKeys = ['a', 'b', 'c', 'd', 'e'];
    const outer = squarify(
      kindKeys.map((k) => ({
        k,
        v: data.groups.filter((g) => g.kind === k).reduce((s, g) => s + g.weekly_hours, 0),
      })),
      0,
      0,
      W,
      H
    );
    html = outer
      .map((d) =>
        squarify(
          data.groups.filter((g) => g.kind === d.i.k).map((g) => ({ g, v: g.weekly_hours })),
          d.x + 2,
          d.y + 2,
          d.w - 4,
          d.h - 4
        )
          .map((r) => boxHTML(r, groupCell(r.i.g)))
          .join('')
      )
      .join('');
  }

  m.innerHTML = `<div class="lay">${html}</div>`;
  if (anim && fromRect && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    m.firstChild.animate(
      [
        { transform: `translate(${fromRect.x}px,${fromRect.y}px) scale(${fromRect.w / W},${fromRect.h / H})`, opacity: 0.4 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }
    );
  }
};

const drawList = () => {
  const mx = rank[0].weekly_hours;
  $('list').innerHTML = rank
    .map((g) => {
      const barCls = layer !== 'known' ? '' : g.evidence === 'none' ? 'blank' : g.evidence === 'thin' ? 'thin' : '';
      const right = layer === 'known' ? evidenceShort(g.evidence) : `${fmtHours(g.weekly_hours)} hrs`;
      return `<li><button type="button" data-id="${esc(g.slug)}" aria-current="${openSlug === g.slug}" style="--k:var(--${g.kind})"><span>${esc(g.name)}</span><em class="${barCls}" style="width:${(100 * g.weekly_hours) / mx}%"></em><b>${esc(right)}</b></button></li>`;
    })
    .join('');
};

const dayTitle = (s) => {
  if (s.method === 'survey') return `${s.title}: time as they reported it`;
  if (s.method === 'not stated') return `${s.title}: working time, method not stated`;
  return `${s.title}: timed day`;
};

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const renderDayBlock = (g) => {
  const featured = g.featured_study ? data.studyById.get(g.featured_study) : null;
  if (featured) {
    const isMeasured = featured.study_evidence === 'measured';
    const badgeCls = isMeasured ? 'measured' : 'thin';
    const badgeText = isMeasured
      ? 'Recent, measured'
      : 'Thin evidence';
    const strip = `<div class="strip" aria-hidden="true">${featured.shares
      .map((r, i) => `<i style="flex:${Math.max(0.5, Number(r.value) || 0)} 0 0;--k:var(--${COLORS[i % COLORS.length]})"></i>`)
      .join('')}</div>`;
    const rows = featured.shares
      .map((r, i) => {
        const val = r.qualifier ? `${r.qualifier} ${r.value}%` : `${r.value}%`;
        return `<div class="g"><i style="--k:var(--${COLORS[i % COLORS.length]})"></i><span>${esc(r.activity)}</span><b>${esc(val)}</b></div>`;
      })
      .join('');
    return `<section class="day">
      <div class="day-head">
        <h3>${esc(dayTitle(featured))}</h3>
        <span class="badge ${badgeCls}">${esc(badgeText)}</span>
      </div>
      ${strip}${rows}
      <p class="meta">Share of ${esc(featured.share_of)}. Method: ${esc(featured.method)}. Data: ${esc(fmtDataYears(featured))}. Sample: ${esc(featured.sample)}. ${esc(featured.known_limits)}</p>
      <div class="panel-actions">
        <a class="btn sm ghost" href="${esc(featured.source)}" target="_blank" rel="noopener">Read source ↗</a>
        <a class="btn sm ghost" href="./explore.html?tab=studies&study=${encodeURIComponent(featured.id)}">Inspect in Explore →</a>
      </div>
    </section>`;
  }

  const guessesAllowed = showGuesses && layer !== 'known';
  if (g.estimate && g.estimate.length > 0 && guessesAllowed) {
    const first = g.estimate[0];
    const isPart = first.basis === 'part estimate' && g.estimate.every((r) => r.percent != null);
    const basisLabel = isPart ? 'Part estimate · Not evidence' : 'Guess · Not evidence';
    const body = isPart
      ? `<div class="strip hatched" aria-hidden="true">${g.estimate
          .map((r, i) => `<i style="flex:${Math.max(1, Number(r.percent) || 0)} 0 0;--k:var(--${COLORS[i % COLORS.length]})"></i>`)
          .join('')}</div>` +
        g.estimate
          .map(
            (r, i) =>
              `<div class="g hatched"><i style="--k:var(--${COLORS[i % COLORS.length]})"></i><span>${esc(r.activity)}</span><b>${esc(r.percent)}%</b></div>`
          )
          .join('')
      : `<p class="meta">Typical activities only — no time shares, since no study anchors them.</p>
         <ul>${g.estimate.map((r) => `<li>${esc(r.activity)}</li>`).join('')}</ul>`;
    return `<section class="day">
      <div class="day-head">
        <h3>A ${esc(first.job)}'s day</h3>
        <span class="badge guess">${esc(basisLabel)}</span>
      </div>
      ${body}
      <p class="assumption"><strong>Assumption:</strong> ${esc(first.assumption)}</p>
      <div class="panel-actions">
        <button type="button" class="btn sm ghost" id="switch-to-tasks">Show official O*NET tasks instead</button>
      </div>
    </section>`;
  }

  const suppressedNote =
    g.estimate && g.estimate.length > 0 && layer === 'known'
      ? '<p class="meta">Hatched guesses are hidden in the <em>What\'s known</em> layer. Switch to <em>Hours</em> to view them.</p>'
      : '<p class="meta">No whole-day time study is featured here. Showing official tasks with no time shares.</p>';

  return `<section class="day" id="onet-day">
    <div class="day-head">
      <h3>Official job description tasks</h3>
      <span class="badge neutral">No time shares</span>
    </div>
    ${suppressedNote}
    <div id="onet-tasks-body"><p class="meta">Loading tasks from O*NET 31.0…</p></div>
  </section>`;
};

const hydrateTasks = async (g, seq) => {
  const host = $('onet-tasks-body');
  if (!host) return;
  try {
    const t = await loadTasksForJob(g.rep_job);
    if (seq !== taskRenderSeq) return;
    const job = data.jobByCode.get(g.rep_job);
    const onet = onetLink(job);
    const items = (t.core.length ? t.core : t.other).slice(0, 5);
    host.innerHTML = `
      <p class="meta">Representative job: <strong>${esc(job ? job.title : g.rep_job)}</strong></p>
      <ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="panel-actions">
        <a class="btn sm ghost" href="${esc(onet.href)}" target="_blank" rel="noopener">${esc(onet.label)}</a>
        <a class="btn sm ghost" href="./explore.html?tab=jobs&job=${encodeURIComponent(g.rep_job)}">Open job in Explore →</a>
      </div>`;
  } catch (err) {
    if (seq !== taskRenderSeq) return;
    host.innerHTML = `<p class="meta">Could not load tasks: ${esc(err.message)}</p>`;
  }
};

const renderInfo = () => {
  const seq = ++taskRenderSeq;
  const g = openSlug && openSlug !== 'smaller' ? data.groupBySlug.get(openSlug) : null;

  if (!g) {
    if (openSlug === 'smaller') {
      const mi = minorGroups();
      $('info').innerHTML = `
        <h2>Smaller groups</h2>
        <p class="kind">${mi.length} kinds of work, each under 2.5% of total weekly hours. Tap one to look inside.</p>
        <div class="panel-actions">
          <button type="button" class="btn sm" id="copy-plot-link">Copy link</button>
        </div>
        <h3>In this corner</h3>
        ${mi
          .map(
            (x) =>
              `<div class="r"><span>${esc(x.name)}</span><em style="width:${(100 * x.weekly_hours) / mi[0].weekly_hours}%;background:var(--${x.kind})"></em><b>${fmtPct((100 * x.weekly_hours) / totalHours)}</b></div>`
          )
          .join('')}`;
      $('copy-plot-link')?.addEventListener('click', (e) => copyLink(e.currentTarget));
      return;
    }

    const mx = rank[0].weekly_hours;
    $('info').innerHTML = `
      <h2>The whole map</h2>
      <p class="kind">All ${data.groups.length} occupation groups, 2025</p>
      <div class="fig">
        <div><b>${fmtHours(totalHours)}</b><span>hours a week</span></div>
        <div><b>${fmtJobs(totalPeople)}</b><span>people at work</span></div>
        <div><b>${fmtPct(homeShare)}</b><span>of hours worked from home</span></div>
        <div><b>${measuredGroups} of ${data.groups.length}</b><span>groups timed since 2015 (${measuredJobs} of ${data.jobs.length} jobs)</span></div>
      </div>
      <h3>Largest plots by hours</h3>
      ${rank
        .slice(0, 6)
        .map(
          (x) =>
            `<div class="r"><span>${esc(x.name)}</span><em style="width:${(100 * x.weekly_hours) / mx}%;background:var(--${x.kind})"></em><b>${fmtPct((100 * x.weekly_hours) / totalHours)}</b></div>`
        )
        .join('')}
      <div class="panel-actions" style="margin-top:16px">
        <a class="btn primary" href="./explore.html?tab=jobs">Explore all ${data.jobs.length} jobs →</a>
        <a class="btn" href="./explore.html?tab=studies">See ${data.studies.length} studies →</a>
      </div>`;
    return;
  }

  const gJobsCount = data.jobs.filter((j) => j.group === g.code).length;
  const gStudies = data.studiesByGroup.get(g.code) || [];
  const otherStudies = gStudies.filter((s) => s.id !== g.featured_study);
  const rankIdx = rank.findIndex((x) => x.code === g.code) + 1;
  const selectedJob = selectedJobCode ? data.jobByCode.get(selectedJobCode) : null;
  const jobChip =
    selectedJob && selectedJob.group === g.code
      ? `<div class="panel-chip">
          <span>Selected job: <strong>${esc(selectedJob.title)}</strong></span>
          <a class="btn sm ghost" href="./explore.html?tab=jobs&job=${encodeURIComponent(selectedJob.code)}">Open in Explore →</a>
        </div>`
      : '';

  const studyLink =
    gStudies.length > 0
      ? `<a class="btn sm ghost" href="./explore.html?tab=studies&group=${encodeURIComponent(g.slug)}">See studies (${gStudies.length}) →</a>`
      : `<a class="btn sm ghost" href="./explore.html?tab=jobs&group=${encodeURIComponent(g.slug)}&evidence=none">0 studies — browse jobs →</a>`;

  const otherStudiesHTML = gStudies.length
    ? (otherStudies.length ? `<h3>${g.featured_study ? 'More time studies' : 'Time studies'} (${otherStudies.length})</h3>` : '') +
      otherStudies
        .map((s) => {
          const compareTarget = gStudies.length > 1
            ? [s, ...gStudies.filter((x) => x.id !== s.id)].slice(0, 4).map((x) => x.id).join(',')
            : '';
          return `<div class="st">
            <div class="day-head">
              <b>${esc(s.title)}</b>
              <span class="badge ${s.study_evidence === 'measured' ? 'measured' : 'thin'}">${esc(evidenceShort(s.study_evidence))}</span>
            </div>
            <p><strong>${esc(s.method)}</strong> · ${esc(fmtDataYears(s))} · ${esc(s.sample)}. Share of ${esc(s.share_of)}. ${esc(s.known_limits)}</p>
            ${renderStudyBars(s)}
            <div class="panel-actions">
              <a class="btn sm ghost" href="${esc(s.source)}" target="_blank" rel="noopener">Source ↗</a>
              <a class="btn sm ghost" href="./explore.html?tab=studies&study=${encodeURIComponent(s.id)}">Details</a>
              ${compareTarget ? `<a class="btn sm ghost" href="./explore.html?tab=compare&s=${encodeURIComponent(compareTarget)}">Compare with this group's studies →</a>` : ''}
            </div>
          </div>`;
        })
        .join('')
    : `<div class="void blank" aria-hidden="true"></div>
       <p class="kind">We didn't find a usable time study for this group. Some jobs were searched much less than others, so one may exist.</p>`;

  $('info').innerHTML = `
    <div class="day-head">
      <h2>${esc(g.official_name)}</h2>
      <span class="badge ${g.evidence}">${esc(evidenceLabel(g.evidence))}</span>
    </div>
    <p class="kind">${esc(g.kind_name)}. Number ${rankIdx} of ${data.groups.length} by hours.</p>
    <div class="panel-actions">
      <a class="btn sm primary" href="./explore.html?tab=jobs&group=${encodeURIComponent(g.slug)}">See all ${gJobsCount} jobs →</a>
      ${studyLink}
      <button type="button" class="btn sm ghost" id="copy-plot-link">Copy link</button>
    </div>
    ${jobChip}
    ${renderDayBlock(g)}
    <div class="fig">
      <div><b>${fmtHours(g.weekly_hours)}</b><span>hours a week (${fmtPct((100 * g.weekly_hours) / totalHours)} of US)</span></div>
      <div><b>${fmtJobs(g.people_at_work)}</b><span>people at work</span></div>
      <div><b>${g.avg_week_hours.toFixed(1)}</b><span>average hours/week</span></div>
      <div><b>${fmtPct(g.pct_hours_at_home)}</b><span>of hours worked from home</span></div>
      <div><b>${fmtMoney(g.mean_pay)}</b><span>average yearly pay</span></div>
      <div><b>${fmtJobs(g.jobs)}</b><span>jobs with an employer</span></div>
    </div>
    ${otherStudiesHTML}`;

  $('copy-plot-link')?.addEventListener('click', (e) => copyLink(e.currentTarget));
  $('switch-to-tasks')?.addEventListener('click', () => {
    showGuesses = false;
    $('guess-toggle').checked = false;
    render(false);
  });
  if ($('onet-tasks-body')) hydrateTasks(g, seq);
};

const NOTE = {
  size: 'Plot area is weekly hours. Color shows the broad kind of work, named when you open a plot.',
  known: "Full color: at least one study that timed work from 2015 or later (checked beyond press reports). Pale: thin evidence only. Hatched: none found.",
};

const render = (anim = false) => {
  const z = Boolean(openSlug);
  const gOpen = openSlug && openSlug !== 'smaller' ? data.groupBySlug.get(openSlug) : null;
  $('map').hidden = view !== 'map';
  $('list').hidden = view !== 'list';
  $('crumb').hidden = !z || view !== 'map';
  $('where').textContent = gOpen ? gOpen.name : z ? 'Smaller groups' : '';
  $('note').textContent =
    gOpen && view === 'map'
      ? 'Inside a plot, area is the number of employer jobs (BLS publishes hours only by group). Click any named job to open it in Explore.'
      : NOTE[layer];

  for (const b of $('layers').children) b.setAttribute('aria-pressed', b.dataset.l === layer);
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.v === view);
  $('guess-toggle').checked = showGuesses && layer !== 'known';
  $('guess-toggle').disabled = layer === 'known';
  $('guess-label').title =
    layer === 'known'
      ? "Guesses are hidden while viewing the What's known layer"
      : 'Show or hide hatched guessed days for un-timed groups';

  if (view === 'map') drawMap(anim);
  else drawList();
  renderInfo();
};

const go = (slugOrId, rect = null, jobCode = null) => {
  fromRect = rect;
  selectedJobCode = jobCode;
  const target = slugOrId ? `#${slugOrId}` : '';
  if (location.hash !== target && (slugOrId || location.hash)) {
    location.hash = slugOrId || 'map';
  } else {
    route();
  }
};

const route = () => {
  const rawHash = location.hash.slice(1);
  const bySlug = data.groupBySlug.get(rawHash);
  const byCode = data.groupByCode.get(rawHash);
  if (bySlug) openSlug = bySlug.slug;
  else if (byCode) openSlug = byCode.slug;
  else if (rawHash === 'smaller') openSlug = 'smaller';
  else openSlug = null;
  render(true);
  fromRect = null;
};

const wireEvents = () => {
  addEventListener('hashchange', route);

  $('map').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const p = b.getBoundingClientRect();
    const m = $('map').getBoundingClientRect();
    go(b.dataset.id, { x: p.left - m.left, y: p.top - m.top, w: p.width, h: p.height });
    $('back').focus({ preventScroll: true });
  });

  $('list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const id = b.dataset.id;
    go(id);
    document.querySelector(`#list [data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    if (innerWidth <= 860) $('info').scrollIntoView({ block: 'start' });
  });

  $('back').addEventListener('click', () => {
    const gOpen = data.groupBySlug.get(openSlug);
    const goSmaller = small() && gOpen && minorGroups().some((x) => x.code === gOpen.code);
    go(goSmaller ? 'smaller' : null);
  });

  $('layers').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-l]');
    if (!b) return;
    layer = b.dataset.l;
    if (data.groupBySlug.has(openSlug) && view === 'map') go(null);
    else render(false);
  });

  $('views').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    view = b.dataset.v;
    render(false);
  });

  $('guess-toggle').addEventListener('change', (e) => {
    showGuesses = e.target.checked;
    render(false);
  });

  const doSearch = () => {
    const q = $('q').value.trim().toLowerCase();
    const hits = $('hits');
    if (q.length < 2) {
      hits.hidden = true;
      return;
    }
    const out = [];
    for (const g of data.groups) {
      if (`${g.name} ${g.official_name}`.toLowerCase().includes(q)) {
        out.push({ title: g.official_name, sub: `Group · ${fmtHours(g.weekly_hours)} hrs/wk`, slug: g.slug, jobCode: null });
      }
    }
    for (const j of data.jobs) {
      if (j.title.toLowerCase().includes(q) || j.code.toLowerCase().includes(q)) {
        const g = data.groupByCode.get(j.group);
        out.push({
          title: j.title,
          sub: `${g ? g.name : j.group} · ${fmtJobs(j.jobs)} jobs · ${evidenceShort(j.evidence)}`,
          slug: j.group_slug,
          jobCode: j.code,
          sortJobs: j.jobs || 0,
        });
      }
    }
    out.sort((a, b) => (a.jobCode ? 1 : 0) - (b.jobCode ? 1 : 0) || (b.sortJobs || 0) - (a.sortJobs || 0));
    hits.innerHTML = out.length
      ? out
          .slice(0, 8)
          .map(
            (x) =>
              `<button type="button" data-slug="${esc(x.slug)}" data-job="${esc(x.jobCode || '')}">${esc(x.title)}<small>${esc(x.sub)}</small></button>`
          )
          .join('')
      : '<p>No matching group or job found. Try a broader word.</p>';
    hits.hidden = false;
  };

  $('q').addEventListener('input', doSearch);
  $('q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('hits').querySelector('button')?.click();
    if (e.key === 'Escape') $('hits').hidden = true;
  });
  $('hits').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-slug]');
    if (!b) return;
    $('hits').hidden = true;
    $('q').value = '';
    view = 'map';
    go(b.dataset.slug, null, b.dataset.job || null);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.find')) $('hits').hidden = true;
  });

  const ro = new ResizeObserver(() => {
    const w = $('map').clientWidth;
    if (w && w !== lastWidth) {
      lastWidth = w;
      drawMap(false);
    }
  });
  ro.observe($('map'));
};

loadCoreData()
  .then((loaded) => {
    data = loaded;
    totalHours = data.groups.reduce((s, g) => s + g.weekly_hours, 0);
    totalPeople = data.groups.reduce((s, g) => s + g.people_at_work, 0);
    homeShare = data.groups.reduce((s, g) => s + g.weekly_hours * g.pct_hours_at_home, 0) / totalHours;
    measuredGroups = data.groups.filter((g) => g.evidence === 'measured').length;
    measuredJobs = data.jobs.filter((j) => j.evidence === 'measured').length;
    rank = [...data.groups].sort((a, b) => b.weekly_hours - a.weekly_hours);

    $('lead-headline').textContent = `Americans work ${Math.round(totalHours / 1e9)} billion hours a week. Few of them have been timed.`;
    $('lead-sub').innerHTML = `We found a time study with data from 2015 or later for <strong>${measuredGroups} of ${data.groups.length} groups</strong> and <strong>${measuredJobs} of ${data.jobs.length} jobs</strong>. Bigger plots take more hours. Tap one to look inside.`;

    wireEvents();
    route();
  })
  .catch((err) => {
    $('info').innerHTML = `<h2>Could not load data</h2><p class="kind">${esc(err.message)}</p>`;
  });
