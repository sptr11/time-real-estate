let corePromise = null;
const taskCache = new Map();

export async function loadCoreData() {
  if (!corePromise) {
    corePromise = Promise.all([
      fetch('./data/groups.json').then((r) => {
        if (!r.ok) throw new Error(`Failed to load groups.json (${r.status})`);
        return r.json();
      }),
      fetch('./data/jobs.json').then((r) => {
        if (!r.ok) throw new Error(`Failed to load jobs.json (${r.status})`);
        return r.json();
      }),
      fetch('./data/studies.json').then((r) => {
        if (!r.ok) throw new Error(`Failed to load studies.json (${r.status})`);
        return r.json();
      }),
    ]).then(([groups, jobs, studies]) => {
      const groupByCode = new Map(groups.map((g) => [g.code, g]));
      const groupBySlug = new Map(groups.map((g) => [g.slug, g]));
      const jobByCode = new Map(jobs.map((j) => [j.code, j]));
      const studyById = new Map(studies.map((s) => [s.id, s]));
      const studiesByGroup = new Map();
      for (const g of groups) studiesByGroup.set(g.code, []);
      for (const s of studies) {
        if (!studiesByGroup.has(s.group)) studiesByGroup.set(s.group, []);
        studiesByGroup.get(s.group).push(s);
      }
      return {
        groups,
        jobs,
        studies,
        groupByCode,
        groupBySlug,
        jobByCode,
        studyById,
        studiesByGroup,
      };
    });
  }
  return corePromise;
}

export async function loadTasksForJob(jobCode) {
  const prefix = String(jobCode || '').slice(0, 2);
  if (!prefix) return { core: [], other: [] };
  if (!taskCache.has(prefix)) {
    taskCache.set(
      prefix,
      fetch(`./data/tasks-${prefix}.json`).then((r) => {
        if (!r.ok) throw new Error(`Failed to load tasks-${prefix}.json (${r.status})`);
        return r.json();
      })
    );
  }
  const shard = await taskCache.get(prefix);
  const rows = shard[jobCode] || [];
  const core = [];
  const other = [];
  for (const [text, isCore] of rows) {
    if (isCore) core.push(text);
    else other.push(text);
  }
  return { core, other };
}
