import { renderJobsScatter, renderStudiesTimeline } from './charts.js';
import { loadCoreData, loadTasksForJob } from './data.js';
import {
  $,
  copyLink,
  downloadCSV,
  esc,
  evidenceLabel,
  evidenceShort,
  fmtDataYears,
  fmtHours,
  fmtHourly,
  fmtJobs,
  fmtJobsExact,
  fmtMeasuredYears,
  fmtMoney,
  fmtWages,
  initTheme,
  onetLink,
  readParams,
  renderStudyBars,
  writeParams,
} from './util.js';

initTheme();

const EV_RANK = { measured: 3, thin: 2, none: 1 };
const MEASURED_METHODS = new Set(['observed', 'system logs', 'random prompts', 'diary']);
const DEFAULT_COMPARE = ['doctors-observed-2016', 'doctors-prompts-2020'];

let data = null;
let taskSeq = 0;

const state = {
  tab: 'jobs',
  // Jobs
  jq: '',
  jgroup: '',
  jsize: '',
  jpay: '',
  jev: '',
  jsort: 'jobs',
  jdir: -1,
  selectedJob: null,
  // Studies
  sq: '',
  sgroup: '',
  smethod: '',
  sera: '',
  scountry: '',
  swhole: '',
  ssort: 'plot_year',
  sdir: -1,
  selectedStudy: null,
  // Compare
  compare: [...DEFAULT_COMPARE],
};

const isMobile = () => window.innerWidth <= 860;

const resolveGroupSlug = (val) => {
  if (!val) return '';
  if (data.groupBySlug.has(val)) return val;
  const g = data.groupByCode.get(val);
  return g ? g.slug : '';
};

const syncUrl = () => {
  if (state.tab === 'jobs') {
    writeParams({
      tab: 'jobs',
      q: state.jq,
      group: state.jgroup,
      size: state.jsize,
      pay: state.jpay,
      evidence: state.jev,
      job: state.selectedJob || '',
    });
  } else if (state.tab === 'studies') {
    writeParams({
      tab: 'studies',
      sq: state.sq,
      group: state.sgroup,
      method: state.smethod,
      era: state.sera,
      country: state.scountry,
      whole: state.swhole,
      study: state.selectedStudy || '',
    });
  } else {
    writeParams({
      tab: 'compare',
      s: state.compare.join(','),
    });
  }
};

const populateGroupSelect = (selectEl) => {
  const opts = ['<option value="">All 22 groups</option>'];
  for (const g of [...data.groups].sort((a, b) => a.name.localeCompare(b.name))) {
    opts.push(`<option value="${esc(g.slug)}">${esc(g.name)}</option>`);
  }
  selectEl.innerHTML = opts.join('');
};

const getFilteredJobs = () => {
  const q = state.jq.trim().toLowerCase();
  const groupObj = state.jgroup ? data.groupBySlug.get(state.jgroup) : null;
  return data.jobs.filter((j) => {
    if (groupObj && j.group !== groupObj.code) return false;
    if (q) {
      const gName = data.groupByCode.get(j.group)?.name || '';
      if (!`${j.title} ${j.code} ${gName}`.toLowerCase().includes(q)) return false;
    }
    if (state.jsize) {
      const n = j.jobs ?? -1;
      if (state.jsize === '1m' && n < 1e6) return false;
      if (state.jsize === '250k' && n < 250e3) return false;
      if (state.jsize === '50k' && n < 50e3) return false;
      if (state.jsize === 'u50k' && !(n >= 0 && n < 50e3)) return false;
    }
    if (state.jpay) {
      if (state.jpay === 'hourly' && j.mean_pay != null) return false;
      if (state.jpay !== 'hourly') {
        if (j.mean_pay == null) return false;
        if (state.jpay === 'u50' && j.mean_pay >= 50000) return false;
        if (state.jpay === '50-80' && (j.mean_pay < 50000 || j.mean_pay >= 80000)) return false;
        if (state.jpay === '80-120' && (j.mean_pay < 80000 || j.mean_pay >= 120000)) return false;
        if (state.jpay === '120p' && j.mean_pay < 120000) return false;
      }
    }
    if (state.jev && j.evidence !== state.jev) return false;
    return true;
  });
};

const sortItems = (items, keyFn, dir) =>
  [...items].sort((a, b) => {
    const va = keyFn(a);
    const vb = keyFn(b);
    const na = va == null || va === '';
    const nb = vb == null || vb === '';
    if (na && nb) return 0;
    if (na) return 1; // Always push nulls to bottom
    if (nb) return -1;
    if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });

const updateSortArrows = (tableId, key, dir) => {
  document.querySelectorAll(`#${tableId} thead th button[data-sort]`).forEach((btn) => {
    const base = btn.dataset.baseLabel || btn.textContent;
    btn.dataset.baseLabel = base;
    if (btn.dataset.sort === key) {
      btn.textContent = `${base} ${dir === 1 ? '▲' : '▼'}`;
      btn.closest('th').setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
    } else {
      btn.textContent = base;
      btn.closest('th').removeAttribute('aria-sort');
    }
  });
};

const renderJobPanel = async (code, openSheet = false) => {
  const seq = ++taskSeq;
  const panel = $('job-panel');
  const body = $('job-panel-body');
  const j = code ? data.jobByCode.get(code) : null;

  if (!j) {
    panel.classList.remove('is-open');
    body.innerHTML = '<p class="kind">Select any job from the chart or table to inspect its pay, tasks, and studies.</p>';
    return;
  }

  if (openSheet && isMobile()) panel.classList.add('is-open');
  const g = data.groupByCode.get(j.group);
  const directStudies = j.studies.map((id) => data.studyById.get(id)).filter(Boolean);
  const groupStudies = j.group_studies.map((id) => data.studyById.get(id)).filter(Boolean);

  const directHtml = directStudies.length
    ? `<h3>Studies of this job (${directStudies.length})</h3>` +
      directStudies
        .map((s) => {
          const related = data.studies.filter((x) => x.group === s.group && x.id !== s.id);
          const pool = directStudies.length > 1 ? directStudies.filter((x) => x.id !== s.id) : related;
          const cmp = pool.length ? [s, ...pool].slice(0, 4).map((x) => x.id).join(',') : '';
          return `<div class="st">
            <div class="day-head">
              <b>${esc(s.title)}</b>
              <span class="badge ${s.study_evidence}">${esc(evidenceShort(s.study_evidence))}</span>
            </div>
            <p><strong>${esc(s.method)}</strong> · ${esc(fmtDataYears(s))} · ${esc(s.sample)}. Share of ${esc(s.share_of)}.</p>
            ${renderStudyBars(s)}
            <p style="margin-top:6px"><em>Limits:</em> ${esc(s.known_limits)}</p>
            <div class="panel-actions">
              <a class="btn sm ghost" href="${esc(s.source)}" target="_blank" rel="noopener">Source ↗</a>
              <button type="button" class="btn sm ghost" data-open-study="${esc(s.id)}">Open in Studies</button>
              ${cmp ? `<button type="button" class="btn sm ghost" data-compare="${esc(cmp)}">Compare with ${directStudies.length > 1 ? 'this job' : 'this group'}'s studies →</button>` : ''}
            </div>
          </div>`;
        })
        .join('')
    : '<p class="kind" style="margin-top:10px">No time study is tied specifically to this BLS job code.</p>';

  const groupStudyHtml = groupStudies.length
    ? `<div class="callout" style="margin-top:12px">
        <strong>Group-wide stud${groupStudies.length === 1 ? 'y' : 'ies'} in ${esc(g ? g.name : j.group)}</strong>
        <p style="margin:4px 0 6px;font-size:13px">Not tied to a single BLS job code, so not counted in this job's own evidence badge.</p>
        ${groupStudies
          .map(
            (s) =>
              `<div style="margin-top:6px"><button type="button" class="btn sm ghost" data-open-study="${esc(s.id)}">${esc(s.title)} (${esc(fmtDataYears(s))}) →</button></div>`
          )
          .join('')}
      </div>`
    : '';

  body.innerHTML = `
    <div class="day-head">
      <h2>${esc(j.title)}</h2>
      <span class="badge ${j.evidence}">${esc(evidenceLabel(j.evidence))}</span>
    </div>
    <p class="kind">SOC ${esc(j.code)} · <a href="./index.html#${esc(j.group_slug)}">${esc(g ? g.official_name : j.group)} (on Map)</a></p>
    <div class="fig">
      <div><b>${fmtJobsExact(j.jobs)}</b><span>employer jobs</span></div>
      <div><b>${j.mean_pay != null ? fmtMoney(j.mean_pay) : fmtHourly(j.mean_hourly_pay)}</b><span>${j.mean_pay != null ? 'mean annual pay' : 'hourly only (annual suppressed)'}</span></div>
      <div><b>${j.median_pay != null ? fmtMoney(j.median_pay) : '—'}</b><span>median annual pay</span></div>
      <div><b>${j.mean_hourly_pay != null ? fmtHourly(j.mean_hourly_pay) : '—'}</b><span>mean hourly pay</span></div>
      <div><b>${fmtWages(j.total_wages)}</b><span>total annual wages</span></div>
      <div><b>${g ? fmtHours(g.weekly_hours) : '—'}</b><span>hours/wk in parent group</span></div>
    </div>
    ${directHtml}
    ${groupStudyHtml}
    <h3>Official job description tasks</h3>
    <div id="job-tasks-host"><p class="kind">Loading O*NET 31.0 tasks…</p></div>`;

  body.querySelectorAll('[data-open-study]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedStudy = btn.dataset.openStudy;
      state.tab = 'studies';
      renderAll(true);
    });
  });
  body.querySelectorAll('[data-compare]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.compare = btn.dataset.compare.split(',').slice(0, 4);
      state.tab = 'compare';
      renderAll(false);
    });
  });

  try {
    const t = await loadTasksForJob(j.code);
    if (seq !== taskSeq) return;
    const host = $('job-tasks-host');
    if (!host) return;
    const all = [
      ...t.core.map((x) => ({ text: x, core: true })),
      ...t.other.map((x) => ({ text: x, core: false })),
    ];
    if (!all.length) {
      host.innerHTML = '<p class="kind">No O*NET task list matched this BLS code.</p>';
      return;
    }
    const renderTasks = (showAll) => {
      const list = showAll ? all : all.slice(0, 8);
      host.innerHTML = `
        <p class="sub-meta" style="margin-bottom:6px">${t.core.length} core tasks, ${t.other.length} supplemental (O*NET 31.0, no time shares).</p>
        <ul style="margin:0;padding-left:18px;font-size:13.5px;display:grid;gap:4px">
          ${list.map((item) => `<li>${esc(item.text)}${item.core ? '' : ' <span class="sub-meta" style="display:inline">(supplemental)</span>'}</li>`).join('')}
        </ul>
        <div class="panel-actions">
          ${all.length > 8 && !showAll ? `<button type="button" class="btn sm ghost" id="show-all-tasks">Show all ${all.length} tasks</button>` : ''}
          <a class="btn sm ghost" href="${esc(onetLink(j).href)}" target="_blank" rel="noopener">${esc(onetLink(j).label)}</a>
        </div>`;
      $('show-all-tasks')?.addEventListener('click', () => renderTasks(true));
    };
    renderTasks(false);
  } catch (err) {
    if (seq !== taskSeq) return;
    const host = $('job-tasks-host');
    if (host) host.innerHTML = `<p class="kind">Could not load tasks: ${esc(err.message)}</p>`;
  }
};

// Rebuilding a table drops keyboard focus and can move the scroll position, so put both back.
const keepPlace = (tbodyId, draw) => {
  const tbody = $(tbodyId);
  const wrap = tbody.closest('.table-wrap');
  const hadFocus = tbody.contains(document.activeElement);
  const top = wrap.scrollTop;
  draw(tbody);
  wrap.scrollTop = top;
  if (hadFocus) tbody.querySelector('tr[aria-selected="true"]')?.focus({ preventScroll: true });
};

const closePanel = (kind) => {
  const panel = $(`${kind}-panel`);
  if (!panel.classList.contains('is-open')) return;
  panel.classList.remove('is-open');
  $(kind === 'job' ? 'jobs-tbody' : 'studies-tbody').querySelector('tr[aria-selected="true"]')?.focus({ preventScroll: true });
};

const renderJobsTab = (openSheet = false) => {
  const filtered = getFilteredJobs();
  const keyFns = {
    title: (j) => j.title,
    group: (j) => data.groupByCode.get(j.group)?.name || '',
    jobs: (j) => j.jobs,
    mean_pay: (j) => j.mean_pay,
    total_wages: (j) => j.total_wages,
    studies: (j) => j.studies.length,
    evidence: (j) => EV_RANK[j.evidence] || 0,
  };
  const sorted = sortItems(filtered, keyFns[state.jsort] || keyFns.jobs, state.jdir);
  updateSortArrows('jobs-table', state.jsort, state.jdir);

  $('jobs-count').textContent = `${filtered.length} of ${data.jobs.length} jobs`;
  const hasFilter = Boolean(state.jq || state.jgroup || state.jsize || state.jpay || state.jev);
  $('jf-reset').hidden = !hasFilter;
  if ($('filter-toggle')) {
    const activeN = [state.jq, state.jgroup, state.jsize, state.jpay, state.jev].filter(Boolean).length;
    $('filter-toggle').textContent = activeN ? `Filters (${activeN})` : 'Filters';
  }

  if (state.selectedJob && !filtered.some((j) => j.code === state.selectedJob)) {
    state.selectedJob = null;
  }
  if (!state.selectedJob && !isMobile() && sorted.length) {
    state.selectedJob = sorted[0].code;
  }

  renderJobsScatter(
    $('jobs-chart'),
    $('jobs-chart-caption'),
    filtered,
    state.selectedJob,
    (code) => {
      state.selectedJob = code;
      renderJobsTab(true);
      syncUrl();
    }
  );

  keepPlace('jobs-tbody', (tbody) => {
  tbody.innerHTML = sorted.length
    ? sorted
        .map((j) => {
          const g = data.groupByCode.get(j.group);
          const payStr =
            j.mean_pay != null
              ? fmtMoney(j.mean_pay)
              : j.mean_hourly_pay != null
                ? `${fmtHourly(j.mean_hourly_pay)}<span class="sub-meta">hourly only</span>`
                : '—';
          const studyStr = `${j.studies.length}${j.group_studies.length ? `<span class="sub-meta">+${j.group_studies.length} group</span>` : ''}`;
          return `<tr data-code="${esc(j.code)}" aria-selected="${j.code === state.selectedJob}" tabindex="0">
            <td class="card-title">${esc(j.title)}<span class="sub-meta">${esc(j.code)}</span></td>
            <td data-label="Group">${esc(g ? g.name : j.group)}</td>
            <td data-label="Jobs" class="r-align">${fmtJobs(j.jobs)}</td>
            <td data-label="Avg pay" class="r-align">${payStr}</td>
            <td data-label="Total wages" class="r-align">${fmtWages(j.total_wages)}</td>
            <td data-label="Studies" class="r-align">${studyStr}</td>
            <td data-label="Evidence"><span class="badge ${j.evidence}">${esc(evidenceShort(j.evidence))}</span></td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="7" style="text-align:center;color:var(--mute);padding:24px">No jobs match these filters.</td></tr>';
  });

  renderJobPanel(state.selectedJob, openSheet);
  if (openSheet && isMobile()) $('job-panel-close').focus({ preventScroll: true });
};

const getFilteredStudies = () => {
  const q = state.sq.trim().toLowerCase();
  const groupObj = state.sgroup ? data.groupBySlug.get(state.sgroup) : null;
  return data.studies.filter((s) => {
    if (groupObj && s.group !== groupObj.code) return false;
    if (q) {
      const hay = `${s.title} ${s.known_limits} ${s.funder} ${s.places} ${s.sample} ${s.share_of} ${s.job_list.map((x) => x.title).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (state.smethod && s.method !== state.smethod) return false;
    if (state.sera) {
      if (state.sera === 'unstated' && !s.year_inferred) return false;
      if (state.sera === '2015p' && (s.year_inferred || (s.data_to ?? s.data_from ?? 0) < 2015)) return false;
      if (state.sera === '2000-2014') {
        const y = s.data_to ?? s.data_from;
        if (s.year_inferred || y == null || y < 2000 || y > 2014) return false;
      }
      if (state.sera === 'pre2000') {
        const y = s.data_to ?? s.data_from;
        if (s.year_inferred || y == null || y >= 2000) return false;
      }
    }
    if (state.scountry && s.country !== state.scountry) return false;
    if (state.swhole && s.covers_whole_day !== state.swhole) return false;
    return true;
  });
};

const renderStudyPanel = (id, openSheet = false) => {
  const panel = $('study-panel');
  const body = $('study-panel-body');
  const s = id ? data.studyById.get(id) : null;
  if (!s) {
    panel.classList.remove('is-open');
    body.innerHTML = '<p class="kind">Select any study to inspect its split, provenance, and limits.</p>';
    return;
  }
  if (openSheet && isMobile()) panel.classList.add('is-open');
  const g = data.groupByCode.get(s.group);
  const jobLinks = s.job_list.length
    ? s.job_list
        .map(
          (jl) =>
            `<button type="button" class="btn sm ghost" data-open-job="${esc(jl.code)}">${esc(jl.title)}</button>`
        )
        .join(' ')
    : `<span class="sub-meta">Group-wide study (${esc(g ? g.name : s.group)}; not tied to a single BLS job code)</span>`;

  body.innerHTML = `
    <div class="day-head">
      <h2>${esc(s.title)}</h2>
      <span class="badge ${s.study_evidence}">${esc(evidenceLabel(s.study_evidence))}</span>
    </div>
    <p class="kind">${esc(g ? g.official_name : s.group)} · <a href="./index.html#${esc(s.group_slug)}">View on Map</a></p>
    <div class="share-of-box" style="margin:12px 0">
      <strong>Shares are of:</strong> ${esc(s.share_of)}
      <span class="badge neutral" style="margin-left:6px">${s.covers_whole_day === 'yes' ? 'Whole day' : 'Partial only'}</span>
    </div>
    ${renderStudyBars(s)}
    <div class="callout warn" style="margin-top:14px">
      <strong>Known limits:</strong> ${esc(s.known_limits)}
    </div>
    <div class="compare-meta" style="margin-top:12px;border-top:0;padding-top:0">
      <dl>
        <dt>Year of data / published</dt>
        <dd>${esc(fmtMeasuredYears(s))} (published ${esc(s.published)})</dd>
        <dt>Method</dt>
        <dd>${esc(s.method)}</dd>
        <dt>Sample &amp; places</dt>
        <dd>${esc(s.sample)} · ${esc(s.places)} (${esc(s.country)})</dd>
        <dt>Funder</dt>
        <dd>${esc(s.funder || 'Not stated')}</dd>
        <dt>How we checked it</dt>
        <dd><span class="badge neutral">${esc(s.checked)}</span></dd>
        <dt>Matched BLS jobs</dt>
        <dd style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${jobLinks}</dd>
      </dl>
    </div>
    <div class="panel-actions" style="margin-top:14px">
      <a class="btn sm primary" href="${esc(s.source)}" target="_blank" rel="noopener">Read source ↗</a>
      <button type="button" class="btn sm" id="study-add-compare">Add to Compare →</button>
    </div>`;

  body.querySelectorAll('[data-open-job]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedJob = btn.dataset.openJob;
      state.tab = 'jobs';
      renderAll(true);
    });
  });
  $('study-add-compare')?.addEventListener('click', () => {
    if (!state.compare.includes(s.id)) {
      state.compare = state.compare.length >= 4 ? [...state.compare.slice(1), s.id] : [...state.compare, s.id];
    }
    state.tab = 'compare';
    renderAll(false);
  });
};

const renderStudiesTab = (openSheet = false) => {
  const filtered = getFilteredStudies();
  const keyFns = {
    title: (s) => s.title,
    plot_year: (s) => s.plot_year,
    method: (s) => s.method,
    sample: (s) => s.sample,
    country: (s) => s.country,
    share_of: (s) => s.share_of,
    checked: (s) => s.checked,
  };
  const sorted = sortItems(filtered, keyFns[state.ssort] || keyFns.plot_year, state.sdir);
  updateSortArrows('studies-table', state.ssort, state.sdir);

  $('studies-count').textContent = `${filtered.length} of ${data.studies.length} studies`;
  const hasFilter = Boolean(state.sq || state.sgroup || state.smethod || state.sera || state.scountry || state.swhole);
  $('sf-reset').hidden = !hasFilter;
  if ($('filter-toggle')) {
    const activeN = [state.sq, state.sgroup, state.smethod, state.sera, state.scountry, state.swhole].filter(Boolean).length;
    $('filter-toggle').textContent = activeN ? `Filters (${activeN})` : 'Filters';
  }

  if (state.selectedStudy && !filtered.some((s) => s.id === state.selectedStudy)) {
    state.selectedStudy = null;
  }
  if (!state.selectedStudy && !isMobile() && sorted.length) {
    state.selectedStudy = sorted[0].id;
  }

  renderStudiesTimeline($('studies-chart'), filtered, state.selectedStudy, (id) => {
    state.selectedStudy = id;
    renderStudiesTab(true);
    syncUrl();
  });

  keepPlace('studies-tbody', (tbody) => {
  tbody.innerHTML = sorted.length
    ? sorted
        .map((s) => {
          const jobsLabel = s.job_list.length
            ? s.job_list.map((x) => x.title).slice(0, 2).join(', ') + (s.job_list.length > 2 ? ` +${s.job_list.length - 2}` : '')
            : 'Group-wide';
          return `<tr data-id="${esc(s.id)}" aria-selected="${s.id === state.selectedStudy}" tabindex="0">
            <td class="card-title">${esc(s.title)}<span class="sub-meta">${esc(jobsLabel)}</span></td>
            <td data-label="Data year" class="num">${esc(fmtDataYears(s))}</td>
            <td data-label="Method">${esc(s.method)}</td>
            <td data-label="Sample">${esc(s.sample)}</td>
            <td data-label="Country">${esc(s.country)}</td>
            <td data-label="Share of">${esc(s.share_of)}<span class="sub-meta">${s.covers_whole_day === 'yes' ? 'Whole day' : 'Partial'}</span></td>
            <td data-label="Checked"><span class="badge neutral">${esc(s.checked)}</span></td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="7" style="text-align:center;color:var(--mute);padding:24px">No studies match these filters.</td></tr>';
  });

  renderStudyPanel(state.selectedStudy, openSheet);
  if (openSheet && isMobile()) $('study-panel-close').focus({ preventScroll: true });
};

const studyOptionsHTML = (selectedId) => {
  const taken = new Set(state.compare.filter((id) => id !== selectedId));
  const byGroup = new Map();
  for (const s of data.studies) {
    if (!byGroup.has(s.group)) byGroup.set(s.group, []);
    byGroup.get(s.group).push(s);
  }
  const out = [];
  for (const g of data.groups) {
    const list = byGroup.get(g.code);
    if (!list || !list.length) continue;
    out.push(`<optgroup label="${esc(g.name)}">`);
    for (const s of list) {
      out.push(
        `<option value="${esc(s.id)}"${s.id === selectedId ? ' selected' : ''}${taken.has(s.id) ? ' disabled' : ''}>${esc(s.title)} (${esc(fmtDataYears(s))}, ${esc(s.method)})</option>`
      );
    }
    out.push('</optgroup>');
  }
  return out.join('');
};

const renderCompareTab = () => {
  // Keep 2..4 different, valid IDs strictly from studies.json
  const valid = [...new Set(state.compare)].filter((id) => data.studyById.has(id)).slice(0, 4);
  state.compare = valid.length >= 2 ? valid : [...DEFAULT_COMPARE];

  const controls = $('compare-controls');
  controls.innerHTML = state.compare
    .map(
      (id, idx) => `<div class="compare-slot">
        <label class="filter-field">Study ${idx + 1}
          <select data-slot="${idx}">${studyOptionsHTML(id)}</select>
        </label>
        ${state.compare.length > 2 ? `<button type="button" class="btn sm ghost" data-remove="${idx}" aria-label="Remove study ${idx + 1}">Remove</button>` : ''}
      </div>`
    )
    .join('');

  controls.querySelectorAll('select[data-slot]').forEach((sel) => {
    sel.addEventListener('change', () => {
      state.compare[Number(sel.dataset.slot)] = sel.value;
      renderCompareTab();
      syncUrl();
    });
  });
  controls.querySelectorAll('button[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.compare.splice(Number(btn.dataset.remove), 1);
      renderCompareTab();
      syncUrl();
    });
  });

  $('compare-add').disabled = state.compare.length >= 4;

  const studies = state.compare.map((id) => data.studyById.get(id)).filter(Boolean);

  // Example explainer when the two conflicting clinic-doctor studies are loaded
  const hasDocPair =
    studies.some((s) => s.id === 'doctors-observed-2016') &&
    studies.some((s) => s.id === 'doctors-prompts-2020');
  $('compare-example-note').innerHTML = hasDocPair
    ? `<div class="callout">
        <strong>Why these two clinic doctor studies disagree:</strong>
        One reports <strong>27%</strong> face-to-face patient time; the other reports <strong>66.5%</strong> patient care.
        They measure different things: the 2016 observed study separates electronic-record desk work out of the office day, whereas the 2020 prompt study excludes personal time and counts typing in the record while with a patient as patient care.
      </div>`
    : '';

  // Automatic methodology & denominator warnings
  const warnings = [];
  const units = new Set(studies.flatMap((s) => s.shares.map((x) => x.unit)));
  if (units.size > 1) {
    warnings.push('Mixed units: some studies report percentages while others report hours (e.g., hours per 8 scheduled hours). Do not compare bar lengths directly.');
  }
  const shareOfs = new Set(studies.map((s) => s.share_of.toLowerCase()));
  if (shareOfs.size > 1) {
    warnings.push('Different denominators: these studies measure shares of different things (see each card\'s "Shares are of" box).');
  }
  const wholes = new Set(studies.map((s) => s.covers_whole_day));
  if (wholes.size > 1) {
    warnings.push('Whole day vs. partial shift: at least one study covers only part of the workday.');
  }
  const hasMeasuredMethod = studies.some((s) => MEASURED_METHODS.has(s.method));
  const hasSurveyOrUnstated = studies.some((s) => !MEASURED_METHODS.has(s.method));
  if (hasMeasuredMethod && hasSurveyOrUnstated) {
    warnings.push('Mixed methods: compares timed/logged measurements against self-reported surveys or unstated methods.');
  }
  $('compare-warnings').innerHTML = warnings.length
    ? `<div class="callout warn" role="alert"><strong>Compare with caution</strong><ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`
    : '';

  $('compare-grid').innerHTML = studies
    .map((s) => {
      const g = data.groupByCode.get(s.group);
      return `<article class="compare-card">
        <div>
          <div class="day-head">
            <h3>${esc(s.title)}</h3>
            <span class="badge ${s.study_evidence}">${esc(evidenceShort(s.study_evidence))}</span>
          </div>
          <p class="sub-meta">${esc(g ? g.name : s.group)}</p>
        </div>
        <div class="share-of-box">
          <strong>Shares are of:</strong> ${esc(s.share_of)}
          <span class="badge neutral" style="margin-left:4px">${s.covers_whole_day === 'yes' ? 'Whole day' : 'Partial'}</span>
        </div>
        <div>${renderStudyBars(s)}</div>
        <div class="compare-meta">
          <dl>
            <dt>Data years</dt><dd>${esc(fmtMeasuredYears(s))} (published ${esc(s.published)})</dd>
            <dt>Covers whole day</dt><dd>${esc(s.covers_whole_day)}</dd>
            <dt>Method</dt><dd>${esc(s.method)}</dd>
            <dt>Sample</dt><dd>${esc(s.sample)}</dd>
            <dt>Places</dt><dd>${esc(s.places)} (${esc(s.country)})</dd>
            <dt>Checked</dt><dd>${esc(s.checked)}</dd>
            <dt>Known limits</dt><dd>${esc(s.known_limits)}</dd>
          </dl>
          <div class="panel-actions" style="margin-top:8px">
            <a class="btn sm ghost" href="${esc(s.source)}" target="_blank" rel="noopener">Source ↗</a>
          </div>
        </div>
      </article>`;
    })
    .join('');
};

const renderAll = (openSheet = false) => {
  const tabs = ['jobs', 'studies', 'compare'];
  for (const t of tabs) {
    $(`view-${t}`).hidden = state.tab !== t;
    $(`tab-${t}`).setAttribute('aria-selected', String(state.tab === t));
  }
  $('filter-toggle').hidden = state.tab === 'compare';

  if (state.tab === 'jobs') renderJobsTab(openSheet);
  else if (state.tab === 'studies') renderStudiesTab(openSheet);
  else renderCompareTab();

  syncUrl();
};

const handleExportCSV = () => {
  if (state.tab === 'jobs') {
    const rows = getFilteredJobs().map((j) => [
      j.code,
      j.title,
      data.groupByCode.get(j.group)?.name || j.group,
      j.jobs,
      j.mean_pay,
      j.median_pay,
      j.mean_hourly_pay,
      j.total_wages,
      j.studies.length,
      j.evidence,
    ]);
    downloadCSV(
      'time-real-estate-jobs.csv',
      ['code', 'title', 'group', 'jobs', 'mean_pay', 'median_pay', 'mean_hourly_pay', 'total_wages', 'studies', 'evidence'],
      rows
    );
  } else if (state.tab === 'studies') {
    const rows = getFilteredStudies().map((s) => [
      s.id,
      s.title,
      data.groupByCode.get(s.group)?.name || s.group,
      s.jobs,
      s.data_from,
      s.data_to,
      s.published,
      s.method,
      s.sample,
      s.country,
      s.share_of,
      s.covers_whole_day,
      s.checked,
      s.known_limits,
      s.source,
    ]);
    downloadCSV(
      'time-real-estate-studies.csv',
      ['id', 'title', 'group', 'jobs', 'data_from', 'data_to', 'published', 'method', 'sample', 'country', 'share_of', 'covers_whole_day', 'checked', 'known_limits', 'source'],
      rows
    );
  } else {
    const rows = [];
    for (const id of state.compare) {
      const s = data.studyById.get(id);
      if (!s) continue;
      for (const sh of s.shares) {
        rows.push([s.id, s.title, s.share_of, s.method, fmtDataYears(s), sh.activity, sh.value, sh.unit, sh.qualifier, sh.calculated]);
      }
    }
    downloadCSV(
      'time-real-estate-compare.csv',
      ['study_id', 'title', 'share_of', 'method', 'data_years', 'activity', 'value', 'unit', 'qualifier', 'calculated'],
      rows
    );
  }
};

const wireControls = () => {
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    state.tab = b.dataset.tab;
    renderAll(false);
  });

  $('copy-link').addEventListener('click', (e) => copyLink(e.currentTarget));
  $('export-csv').addEventListener('click', handleExportCSV);

  $('filter-toggle').addEventListener('click', () => {
    const bar = state.tab === 'jobs' ? $('jobs-filters') : $('studies-filters');
    const open = bar.classList.toggle('is-open');
    $('filter-toggle').setAttribute('aria-expanded', String(open));
  });

  $('job-panel-close').addEventListener('click', () => closePanel('job'));
  $('study-panel-close').addEventListener('click', () => closePanel('study'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePanel('job');
      closePanel('study');
    }
  });

  // Jobs filters
  $('jf-q').addEventListener('input', (e) => { state.jq = e.target.value; renderJobsTab(); syncUrl(); });
  $('jf-group').addEventListener('change', (e) => { state.jgroup = e.target.value; renderJobsTab(); syncUrl(); });
  $('jf-size').addEventListener('change', (e) => { state.jsize = e.target.value; renderJobsTab(); syncUrl(); });
  $('jf-pay').addEventListener('change', (e) => { state.jpay = e.target.value; renderJobsTab(); syncUrl(); });
  $('jf-evidence').addEventListener('change', (e) => { state.jev = e.target.value; renderJobsTab(); syncUrl(); });
  $('jf-reset').addEventListener('click', () => {
    state.jq = state.jgroup = state.jsize = state.jpay = state.jev = '';
    $('jf-q').value = $('jf-group').value = $('jf-size').value = $('jf-pay').value = $('jf-evidence').value = '';
    renderJobsTab();
    syncUrl();
  });

  document.querySelectorAll('#jobs-table thead button[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.sort;
      if (state.jsort === k) state.jdir *= -1;
      else {
        state.jsort = k;
        state.jdir = ['title', 'group'].includes(k) ? 1 : -1;
      }
      renderJobsTab();
    });
  });

  $('jobs-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-code]');
    if (!tr) return;
    state.selectedJob = tr.dataset.code;
    renderJobsTab(true);
    syncUrl();
  });
  $('jobs-tbody').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const tr = e.target.closest('tr[data-code]');
      if (!tr) return;
      e.preventDefault();
      state.selectedJob = tr.dataset.code;
      renderJobsTab(true);
      syncUrl();
    }
  });

  // Studies filters
  $('sf-q').addEventListener('input', (e) => { state.sq = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-group').addEventListener('change', (e) => { state.sgroup = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-method').addEventListener('change', (e) => { state.smethod = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-era').addEventListener('change', (e) => { state.sera = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-country').addEventListener('change', (e) => { state.scountry = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-whole').addEventListener('change', (e) => { state.swhole = e.target.value; renderStudiesTab(); syncUrl(); });
  $('sf-reset').addEventListener('click', () => {
    state.sq = state.sgroup = state.smethod = state.sera = state.scountry = state.swhole = '';
    $('sf-q').value = $('sf-group').value = $('sf-method').value = $('sf-era').value = $('sf-country').value = $('sf-whole').value = '';
    renderStudiesTab();
    syncUrl();
  });

  document.querySelectorAll('#studies-table thead button[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.sort;
      if (state.ssort === k) state.sdir *= -1;
      else {
        state.ssort = k;
        state.sdir = k === 'plot_year' ? -1 : 1;
      }
      renderStudiesTab();
    });
  });

  $('studies-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    state.selectedStudy = tr.dataset.id;
    renderStudiesTab(true);
    syncUrl();
  });
  $('studies-tbody').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      e.preventDefault();
      state.selectedStudy = tr.dataset.id;
      renderStudiesTab(true);
      syncUrl();
    }
  });

  // Redraw the charts when the window crosses the phone width
  matchMedia('(max-width: 640px)').addEventListener('change', () => {
    if (state.tab === 'jobs') renderJobsTab();
    else if (state.tab === 'studies') renderStudiesTab();
  });

  // Compare controls
  $('compare-add').addEventListener('click', () => {
    if (state.compare.length >= 4) return;
    const next = data.studies.find((s) => !state.compare.includes(s.id));
    if (next) state.compare.push(next.id);
    renderCompareTab();
    syncUrl();
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.compare = btn.dataset.preset.split(',').filter((id) => data.studyById.has(id));
      renderCompareTab();
      syncUrl();
    });
  });
};

const hydrateFromUrl = () => {
  const p = readParams();
  const tab = p.get('tab');
  if (tab === 'jobs' || tab === 'studies' || tab === 'compare') state.tab = tab;

  const grp = resolveGroupSlug(p.get('group') || '');
  if (state.tab === 'studies') state.sgroup = grp;
  else state.jgroup = grp;

  state.jq = p.get('q') || '';
  state.jsize = p.get('size') || '';
  state.jpay = p.get('pay') || '';
  state.jev = p.get('evidence') || '';
  state.selectedJob = p.get('job') || null;
  if (state.selectedJob && data.jobByCode.has(state.selectedJob)) {
    state.tab = p.get('tab') || 'jobs';
  }

  state.sq = p.get('sq') || '';
  state.smethod = p.get('method') || '';
  state.sera = p.get('era') || '';
  state.scountry = p.get('country') || '';
  state.swhole = p.get('whole') || '';
  state.selectedStudy = p.get('study') || null;
  if (state.selectedStudy && data.studyById.has(state.selectedStudy) && !tab) {
    state.tab = 'studies';
  }

  if (p.get('s')) {
    const ids = p.get('s').split(',').map((x) => x.trim()).filter((id) => data.studyById.has(id));
    if (ids.length >= 2) state.compare = ids.slice(0, 4);
  }

  $('jf-q').value = state.jq;
  $('jf-group').value = state.jgroup;
  $('jf-size').value = state.jsize;
  $('jf-pay').value = state.jpay;
  $('jf-evidence').value = state.jev;

  $('sf-q').value = state.sq;
  $('sf-group').value = state.sgroup;
  $('sf-method').value = state.smethod;
  $('sf-era').value = state.sera;
  $('sf-country').value = state.scountry;
  $('sf-whole').value = state.swhole;
};

loadCoreData()
  .then((loaded) => {
    data = loaded;
    populateGroupSelect($('jf-group'));
    populateGroupSelect($('sf-group'));
    hydrateFromUrl();
    wireControls();
    renderAll(Boolean((state.tab === 'jobs' && readParams().get('job')) || (state.tab === 'studies' && readParams().get('study'))));
  })
  .catch((err) => {
    $('jobs-tbody').innerHTML = `<tr><td colspan="7">Could not load data: ${esc(err.message)}</td></tr>`;
  });
