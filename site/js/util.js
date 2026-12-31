export const $ = (id) => document.getElementById(id);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const fmtHours = (v) => {
  if (v == null) return '—';
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  return `${Math.round(v / 1e6)}M`;
};

export const fmtJobs = (v) => {
  if (v == null) return '—';
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
  return v.toLocaleString('en-US');
};

export const fmtJobsExact = (v) => (v == null ? '—' : v.toLocaleString('en-US'));

export const fmtMoney = (v) =>
  v == null ? '—' : `$${Math.round(v).toLocaleString('en-US')}`;

export const fmtHourly = (v) =>
  v == null ? '—' : `$${Number(v).toFixed(2)}/hr`;

export const fmtWages = (v) => {
  if (v == null) return '—';
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
};

export const fmtPct = (v) => {
  if (v == null) return '—';
  return v < 10 ? `${Number(v).toFixed(1)}%` : `${Math.round(v)}%`;
};

export const fmtShareValue = (share) => {
  if (!share || share.value == null) return '—';
  const raw = share.unit === 'hours' ? `${share.value} h` : `${share.value}%`;
  if (/\b(third|fifth)$/.test(share.qualifier || '')) return share.qualifier; // the source gives only a fraction
  return share.qualifier ? `${share.qualifier} ${raw}` : raw;
};

export const fmtDataYears = (s) => {
  if (s.data_from != null && s.data_to != null) {
    return s.data_from === s.data_to
      ? String(s.data_from)
      : `${s.data_from}–${String(s.data_to).slice(-2)}`;
  }
  if (s.data_from != null) return `${s.data_from}–? (pub. ${s.published})`;
  if (s.data_to != null) return `?–${s.data_to}`;
  return `Unstated (pub. ${s.published})`;
};

// Same, but without the publication year, for places that already show it.
export const fmtMeasuredYears = (s) =>
  s.data_from == null && s.data_to == null
    ? 'Not stated'
    : s.data_to == null
      ? `From ${s.data_from}, end not confirmed`
      : fmtDataYears(s);

// Some jobs combine several O*NET jobs, so they have no page of their own.
export const onetLink = (job) =>
  job.onet_page
    ? { href: `https://www.onetonline.org/link/summary/${encodeURIComponent(job.code)}.00`, label: 'O*NET page ↗' }
    : { href: `https://www.onetonline.org/find/result?s=${encodeURIComponent(job.title)}`, label: 'Search O*NET ↗' };

export const evidenceLabel = (ev) => {
  if (ev === 'measured') return 'Recent, measured';
  if (ev === 'thin') return 'Thin evidence';
  return 'None found';
};

export const evidenceShort = (ev) => {
  if (ev === 'measured') return 'Measured';
  if (ev === 'thin') return 'Thin';
  return 'None';
};

export const shareSum = (study) =>
  (study.shares || []).reduce((acc, s) => acc + (Number(s.value) || 0), 0);

export const canStackStudy = (study) => {
  if (!study || study.covers_whole_day !== 'yes') return false;
  if (!(study.shares || []).length) return false;
  if (!study.shares.every((x) => x.unit === 'percent')) return false;
  const tot = shareSum(study);
  return tot >= 98.5 && tot <= 101.5;
};

export const renderStudyBars = (study, barColor = 'var(--flood)') => {
  const shares = study.shares || [];
  if (!shares.length) return '<p class="sub-meta">No activity shares recorded.</p>';
  const isHours = shares.some((x) => x.unit === 'hours');
  const maxVal = isHours
    ? Math.max(8, ...shares.map((x) => Number(x.value) || 0))
    : Math.max(...shares.map((x) => Number(x.value) || 0)) <= 45
      ? 50
      : 100;
  const C = ['c', 'a', 'b', 'd', 'e', 'line'];
  const stackable = canStackStudy(study);
  const strip = stackable
    ? `<div class="strip" aria-hidden="true">${shares
        .map(
          (r, i) =>
            `<i style="flex:${Math.max(0.5, Number(r.value) || 0)} 0 0;--k:var(--${C[i % C.length]})"></i>`
        )
        .join('')}</div>`
    : '';
  const rowClass = shares.some((x) => x.qualifier) ? 'r wide' : 'r';
  const rows = shares
    .map((r, i) => {
      const pctWidth = Math.min(100, Math.max(1, (100 * (Number(r.value) || 0)) / maxVal));
      const color = stackable ? `var(--${C[i % C.length]})` : barColor;
      const calc = r.calculated === 'yes' ? '<span class="calc-flag">(calculated remainder)</span>' : '';
      return `<div class="${rowClass}"><span>${esc(r.activity)}${calc}</span><em style="width:${pctWidth.toFixed(1)}%;background:${color}"></em><b>${esc(fmtShareValue(r))}</b></div>`;
    })
    .join('');
  return strip + rows;
};

export const readParams = () => new URLSearchParams(location.search);

export const writeParams = (obj) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v != null && String(v).trim() !== '') p.set(k, String(v));
  }
  const qs = p.toString();
  const next = qs ? `${location.pathname}?${qs}${location.hash}` : `${location.pathname}${location.hash}`;
  history.replaceState(null, '', next);
};

export const copyLink = async (btn, url = location.href) => {
  const orig = btn.dataset.origLabel || btn.textContent;
  btn.dataset.origLabel = orig;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  btn.textContent = 'Link copied';
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.textContent = orig;
  }, 1800);
};

export const csvEscape = (val) => {
  const s = val == null ? '' : String(val);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const downloadCSV = (filename, headers, rows) => {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 250);
};

export const initTheme = () => {
  const btn = document.getElementById('theme-toggle');
  const modes = ['auto', 'light', 'dark'];
  const labels = { auto: 'Theme: Auto', light: 'Theme: Light', dark: 'Theme: Dark' };
  const apply = (mode) => {
    if (mode === 'auto') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = mode;
    }
    if (btn) btn.innerHTML = labels[mode].replace('Theme: ', '<span class="theme-word">Theme: </span>');
  };
  let cur = 'auto';
  try {
    const saved = localStorage.getItem('tre-theme');
    if (modes.includes(saved)) cur = saved;
  } catch {}
  apply(cur);
  if (btn) {
    btn.addEventListener('click', () => {
      cur = modes[(modes.indexOf(cur) + 1) % modes.length];
      apply(cur);
      try {
        localStorage.setItem('tre-theme', cur);
      } catch {}
    });
  }
};
