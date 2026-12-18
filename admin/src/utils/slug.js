// Same rules as the server (server/utils/definition.js). The server has the final say.
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
}

export function slugFormatError(slug) {
  if (!slug) return 'Slug is required.';
  if (slug.length > 100) return 'Slug must be at most 100 characters.';
  if (!SLUG_PATTERN.test(slug)) return 'Use lowercase letters, numbers and single hyphens between them.';
  return null;
}
