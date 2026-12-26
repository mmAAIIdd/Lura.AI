const groups = {
  web: ['frontend-design', 'interface-implementation', 'ui-ux-review', 'playwright-cli'],
  database: ['database-design', 'data-migration', 'supabase', 'supabase-postgres-best-practices'],
};

// Names the profile that produced an installed catalog, so an update can keep it.
export function profileOf(catalog, all) {
  if (all.every((name) => catalog.includes(name))) return 'all';
  return Object.entries(groups).filter(([, skills]) => skills.some((name) => catalog.includes(name))).map(([name]) => name).join(',') || 'core';
}

export function selectSkills(catalog, profile = 'all', partialCatalog = false) {
  if (!Array.isArray(catalog) || new Set(catalog).size !== catalog.length) throw new Error('Invalid Skill catalog.');
  const selections = profile.split(',');
  if (!selections.length || new Set(selections).size !== selections.length || selections.some((name) => !['all', 'core', ...Object.keys(groups)].includes(name)) || (selections.includes('all') && selections.length > 1)) throw new Error('Use --profile all or a comma-separated selection of core,web,database.');
  for (const [group, skills] of Object.entries(groups)) {
    const present = skills.filter((skill) => catalog.includes(skill));
    if (present.length !== skills.length && (!partialCatalog || present.length || selections.includes(group))) {
      const missing = skills.filter((skill) => !catalog.includes(skill));
      throw new Error(`The source lacks the complete ${group} profile (${missing.join(', ')}). Install it from the full distribution.`);
    }
  }
  if (selections.includes('all')) return [...catalog];
  const excluded = new Set(Object.values(groups).flat());
  const enabled = new Set(catalog.filter((name) => !excluded.has(name)));
  for (const name of selections) for (const skill of groups[name] ?? []) enabled.add(skill);
  return catalog.filter((name) => enabled.has(name));
}
