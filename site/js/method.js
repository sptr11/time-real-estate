import { loadCoreData } from './data.js';
import { $, esc, initTheme } from './util.js';

initTheme();

const CHECKED_DESC = {
  'original text': 'Read directly in the original paper, report, or PDF.',
  'page summary': 'Read through a summary of the study page, not line by line.',
  abstract: 'Only the abstract was read.',
  'press report': 'Only news coverage of the study was read.',
};

const ORDER = ['original text', 'page summary', 'abstract', 'press report'];

loadCoreData()
  .then((data) => {
    const measGroups = data.groups.filter((g) => g.evidence === 'measured').length;
    const measJobs = data.jobs.filter((j) => j.evidence === 'measured').length;
    const thinJobs = data.jobs.filter((j) => j.evidence === 'thin').length;

    $('method-stats').innerHTML = `
      <div class="stat-box"><b>${measGroups} of ${data.groups.length}</b><span>groups measured since 2015</span></div>
      <div class="stat-box"><b>${measJobs} of ${data.jobs.length}</b><span>jobs measured since 2015</span></div>
      <div class="stat-box"><b>${thinJobs}</b><span>thin-evidence jobs</span></div>
      <div class="stat-box"><b>${data.studies.length}</b><span>time studies</span></div>`;

    const counts = new Map();
    for (const s of data.studies) {
      counts.set(s.checked, (counts.get(s.checked) || 0) + 1);
    }

    $('checked-tbody').innerHTML = ORDER.map(
      (k) => `<tr>
        <td><span class="badge neutral">${esc(k)}</span></td>
        <td class="r-align num">${counts.get(k) || 0}</td>
        <td>${esc(CHECKED_DESC[k])}</td>
      </tr>`
    ).join('');
  })
  .catch((err) => {
    $('checked-tbody').innerHTML = `<tr><td colspan="3">Could not load live counts: ${esc(err.message)}</td></tr>`;
  });
