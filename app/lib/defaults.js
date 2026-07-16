/* Pressroom default settings — used when no config/settings document exists
   yet, and as the seed for the Settings editor. Mirrors the shape of
   pressroom.config.json. */

export const DEFAULT_SECTIONS = [
  { key: 'highlights', title: 'Highlights', hint: 'what happened that is worth telling' },
  { key: 'progress', title: 'Progress', hint: 'work that moved forward, shipped, or got decided' },
  { key: 'people', title: 'People and meetings', hint: 'visitors, collaborations, talks, welcomes' },
  { key: 'learned', title: 'Learned', hint: 'the thing that changed your thinking' },
  { key: 'upcoming', title: 'Coming up', hint: 'what is next on the calendar' },
  { key: 'publicLine', title: 'One line for the public', hint: 'a single sentence an outsider would enjoy' },
];

export const DEFAULT_SETTINGS = {
  org: {
    name: 'Pressroom',
    tagline: 'periodic logs, compiled and published',
    website: '',
  },
  cadence: 'weekly',
  sections: DEFAULT_SECTIONS,
};

/* Normalize whatever a backend returns into the full settings shape. */
export function normalizeSettings(s) {
  const src = s && typeof s === 'object' ? s : {};
  return {
    org: {
      name: src.org?.name || DEFAULT_SETTINGS.org.name,
      tagline: src.org?.tagline ?? DEFAULT_SETTINGS.org.tagline,
      website: src.org?.website ?? '',
    },
    cadence: src.cadence === 'monthly' ? 'monthly' : 'weekly',
    sections: Array.isArray(src.sections) && src.sections.length
      ? src.sections.map((x) => ({ key: String(x.key || ''), title: String(x.title || x.key || ''), hint: String(x.hint || '') }))
        .filter((x) => x.key)
      : DEFAULT_SECTIONS,
  };
}
