/**
 * The editor keeps the field selection as a Set of dotted paths, for example
 * "title", "cover" and "author.name" ("author" is a relation of the root type).
 *
 * The server stores the same selection as a tree of tables (see server/utils/definition.js).
 * These helpers convert between the two, using the schemas from GET /custom-api/content-types:
 *   { [uid]: { uid, displayName, attributes: { [name]: { kind, type, target? } } } }
 * kind is "fields" | "media" | "components" | "dynamiczones" | "relation".
 */

export const MAX_DEPTH = 5;
const LEAF_KINDS = ['fields', 'media', 'components', 'dynamiczones'];

// Returns the attribute a path points to, or null when the path is not a selectable leaf.
export function resolvePath(schemas, rootUid, path) {
  const parts = path.split('.');
  if (parts.length > MAX_DEPTH + 1) return null;
  let uid = rootUid;
  for (let i = 0; i < parts.length; i += 1) {
    const attribute = schemas[uid]?.attributes?.[parts[i]];
    if (!attribute) return null;
    if (i === parts.length - 1) return LEAF_KINDS.includes(attribute.kind) ? attribute : null;
    if (attribute.kind !== 'relation') return null;
    uid = attribute.target;
  }
  return null;
}

// Stored structure -> Set of paths. Paths that no longer exist in the schema are dropped.
export function structureToSelection(structure, schemas, rootUid) {
  const selection = new Set();
  const walk = (table, prefix, depth) => {
    if (!table || typeof table !== 'object' || depth > MAX_DEPTH) return;
    for (const kind of LEAF_KINDS) {
      for (const item of Array.isArray(table[kind]) ? table[kind] : []) {
        if (item?.selected === true && typeof item.name === 'string') {
          const path = prefix + item.name;
          if (resolvePath(schemas, rootUid, path)) selection.add(path);
        }
      }
    }
    for (const child of Array.isArray(table.populate) ? table.populate : []) {
      if (typeof child?.table === 'string') walk(child, `${prefix}${child.table}.`, depth + 1);
    }
  };
  walk(structure?.populate?.[0], '', 0);
  return selection;
}

// Set of paths -> structure in the shape the server stores.
export function selectionToStructure(selection, schemas, rootUid) {
  const newTable = (table) => ({ table, fields: [], media: [], components: [], dynamiczones: [], populate: [] });
  const root = newTable(schemas[rootUid]?.displayName || '');
  for (const path of selection) {
    const attribute = resolvePath(schemas, rootUid, path);
    if (!attribute) continue;
    const parts = path.split('.');
    let table = root;
    for (const part of parts.slice(0, -1)) {
      let child = table.populate.find((item) => item.table === part);
      if (!child) {
        child = newTable(part);
        table.populate.push(child);
      }
      table = child;
    }
    table[attribute.kind].push({ name: parts[parts.length - 1], selected: true });
  }
  return { populate: [root] };
}

// A sensible start: every plain field of the content type itself.
export function defaultSelection(schemas, uid) {
  const attributes = schemas[uid]?.attributes || {};
  return new Set(Object.keys(attributes).filter((name) => attributes[name].kind === 'fields'));
}

export function countUnder(selection, prefix) {
  let count = 0;
  for (const path of selection) if (path.startsWith(prefix)) count += 1;
  return count;
}

// Every relation path that leads to a selected item, so the editor can open them.
export function relationPathsOf(selection) {
  const open = new Set();
  for (const path of selection) {
    const parts = path.split('.');
    for (let i = 1; i < parts.length; i += 1) open.add(parts.slice(0, i).join('.'));
  }
  return open;
}

export function toSchemaMap(contentTypes) {
  return Object.fromEntries((contentTypes || []).map((contentType) => [contentType.uid, contentType]));
}
