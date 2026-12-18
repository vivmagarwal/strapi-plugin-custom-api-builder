"use strict";

/**
 * Rules for custom API definitions: what may be exposed, how a stored definition
 * becomes a Document Service query, and how a definition sent by the admin panel
 * is checked before it is saved.
 *
 * A definition's `structure` keeps the shape the admin panel has always saved:
 *
 *   { populate: [ {
 *       table: "Book",                                  // root: the content type
 *       fields: [{ name: "title", selected: true }],    // scalar attributes
 *       media: [...], components: [...], dynamiczones: [...],
 *       populate: [ { table: "author", fields: [...], populate: [...] } ]  // relations
 *   } ] }
 *
 * Only items with `selected: true` matter. Nested tables are named after the
 * relation attribute that leads to them.
 */

const CATEGORIES = ["fields", "media", "components", "dynamiczones"];

const SCALAR_TYPES = new Set([
  "string", "text", "richtext", "blocks", "email", "uid", "enumeration",
  "integer", "biginteger", "float", "decimal", "boolean",
  "date", "datetime", "time", "timestamp", "json",
]);

// Always returned by the Document Service, so always safe to select.
const SYSTEM_FIELDS = new Set(["id", "documentId"]);

// Deepest relation level a definition may reach (root is level 0).
const MAX_DEPTH = 5;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 100;
const MAX_NAME_LENGTH = 255;

// Slugs that would collide with the plugin's own routes under /custom-api.
const RESERVED_SLUGS = new Set([
  "find", "create", "update", "delete", "content-types", "validate-slug", "preview",
  "api", "admin", "content-manager", "content-type-builder", "upload", "users-permissions",
]);

/**
 * A custom API may only read collection types created in this project (uid "api::...").
 * This keeps out admin users, API tokens, users-permissions users and roles,
 * and every other plugin's internal data.
 */
function isAllowedContentType(strapi, uid) {
  if (typeof uid !== "string" || !uid.startsWith("api::")) return false;
  const model = strapi.contentTypes[uid];
  return Boolean(model) && model.kind === "collectionType";
}

// Same rule as Strapi's own content API: private flag, the model's
// privateAttributes option, the global api.responses.privateAttributes, passwords.
function isPrivateAttribute(strapi, model, name) {
  const attribute = model.attributes[name];
  if (!attribute) return true;
  if (attribute.private === true || attribute.type === "password") return true;
  const modelPrivate = (model.options && model.options.privateAttributes) || [];
  const globalPrivate = strapi.config.get("api.responses.privateAttributes", []) || [];
  return modelPrivate.includes(name) || globalPrivate.includes(name);
}

/**
 * How the builder may use one attribute of a model:
 * "fields" | "media" | "components" | "dynamiczones" | "relation", or null when
 * the attribute does not exist or must never be exposed.
 */
function kindOf(strapi, model, name) {
  if (SYSTEM_FIELDS.has(name)) return "fields";
  if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(model.attributes, name)) return null;
  if (isPrivateAttribute(strapi, model, name)) return null;

  const attribute = model.attributes[name];
  switch (attribute.type) {
    case "relation":
      return isAllowedContentType(strapi, attribute.target) ? "relation" : null;
    case "media":
      return "media";
    case "component":
      return "components";
    case "dynamiczone":
      return "dynamiczones";
    default:
      return SCALAR_TYPES.has(attribute.type) ? "fields" : null;
  }
}

/**
 * What the admin panel needs to draw the field picker: every allowed content type
 * with only the attributes that may be exposed.
 */
function describeContentTypes(strapi) {
  return Object.keys(strapi.contentTypes)
    .filter((uid) => isAllowedContentType(strapi, uid))
    .map((uid) => {
      const model = strapi.contentTypes[uid];
      const attributes = {};
      for (const name of ["id", "documentId", ...Object.keys(model.attributes)]) {
        if (attributes[name]) continue;
        const kind = kindOf(strapi, model, name);
        if (!kind) continue;
        const attribute = model.attributes[name] || {};
        attributes[name] = {
          kind,
          type: name === "id" ? "integer" : attribute.type || "string",
          ...(kind === "relation" ? { target: attribute.target, relation: attribute.relation } : {}),
        };
      }
      return {
        uid,
        displayName: model.info.displayName,
        draftAndPublish: Boolean(model.options && model.options.draftAndPublish),
        attributes,
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

const selectedItems = (items) =>
  Array.isArray(items) ? items.filter((item) => item && item.selected === true) : [];

/**
 * Walks one table of a stored structure against the live schema.
 * Returns a clean table that holds only selected items that may be exposed,
 * and adds a plain-English line to `issues` for everything it had to drop.
 */
function normalizeTable(strapi, uid, table, depth, path, issues) {
  const model = strapi.getModel(uid);
  const clean = { table: depth === 0 ? model.info.displayName : path[path.length - 1] };
  const where = (name) => [...path, name].join(".");

  for (const category of CATEGORIES) {
    const seen = new Set();
    clean[category] = [];
    for (const item of selectedItems(table && table[category])) {
      const name = item.name;
      if (typeof name !== "string") {
        issues.push(`A selected item in "${path.join(".") || model.info.displayName}" has an invalid name.`);
        continue;
      }
      if (seen.has(name)) continue;
      if (kindOf(strapi, model, name) !== category) {
        issues.push(`"${where(name)}" is private or no longer exists on ${model.info.displayName}, so it is not served.`);
        continue;
      }
      seen.add(name);
      clean[category].push({ name, selected: true });
    }
  }

  clean.populate = [];
  const seenRelations = new Set();
  for (const child of Array.isArray(table && table.populate) ? table.populate : []) {
    const name = child && child.table;
    if (typeof name !== "string" || seenRelations.has(name)) continue;
    if (kindOf(strapi, model, name) !== "relation") {
      // A relation table with nothing selected is harmless leftover data.
      if (hasSelection(child)) {
        issues.push(`"${where(name)}" leads to content that may not be exposed, or no longer exists on ${model.info.displayName}, so it is not served.`);
      }
      continue;
    }
    if (depth + 1 > MAX_DEPTH) {
      if (hasSelection(child)) issues.push(`"${where(name)}" is nested deeper than ${MAX_DEPTH} levels.`);
      continue;
    }
    const nested = normalizeTable(strapi, model.attributes[name].target, child, depth + 1, [...path, name], issues);
    if (isNonEmpty(nested)) {
      seenRelations.add(name);
      clean.populate.push(nested);
    }
  }

  return clean;
}

function hasSelection(table) {
  if (!table || typeof table !== "object") return false;
  return (
    CATEGORIES.some((category) => selectedItems(table[category]).length > 0) ||
    (Array.isArray(table.populate) && table.populate.some(hasSelection))
  );
}

function isNonEmpty(cleanTable) {
  return CATEGORIES.some((category) => cleanTable[category].length > 0) || cleanTable.populate.length > 0;
}

/**
 * Checks a stored structure against the live schema of `uid`.
 * Returns the clean root table and the list of problems found.
 */
function normalizeStructure(strapi, uid, structure) {
  const issues = [];
  const root = structure && Array.isArray(structure.populate) ? structure.populate[0] : undefined;
  if (!root) issues.push("The definition has no field selection.");
  const table = normalizeTable(strapi, uid, root || {}, 0, [], issues);
  return { table, issues };
}

// Turns a clean table into Document Service `fields` and `populate` params.
function toQuery(cleanTable) {
  const query = { fields: cleanTable.fields.map((field) => field.name) };
  const populate = {};
  for (const category of ["media", "components", "dynamiczones"]) {
    for (const item of cleanTable[category]) populate[item.name] = true;
  }
  for (const nested of cleanTable.populate) populate[nested.table] = toQuery(nested);
  if (Object.keys(populate).length > 0) query.populate = populate;
  return query;
}

// Root scalar fields, with their types: the only fields a client may filter or sort on.
function filterableFields(strapi, uid, cleanTable) {
  const model = strapi.getModel(uid);
  return cleanTable.fields.map(({ name }) => ({
    name,
    type: name === "id" ? "integer" : (model.attributes[name] && model.attributes[name].type) || "string",
  }));
}

function countSelected(cleanTable) {
  return (
    CATEGORIES.reduce((sum, category) => sum + cleanTable[category].length, 0) +
    cleanTable.populate.reduce((sum, nested) => sum + countSelected(nested), 0)
  );
}

/**
 * Everything needed to serve a stored definition, or `null` when it must not be served.
 */
function resolveDefinition(strapi, definition) {
  const uid = definition && definition.selectedContentType && definition.selectedContentType.uid;
  if (!isAllowedContentType(strapi, uid)) {
    return { uid, error: `Content type "${uid}" may not be exposed by a custom API.`, issues: [] };
  }
  const { table, issues } = normalizeStructure(strapi, uid, definition.structure);
  return { uid, table, issues };
}

function validateSlugFormat(slug) {
  if (typeof slug !== "string" || slug.length === 0) return "Slug is required.";
  if (slug.length > MAX_SLUG_LENGTH) return `Slug must be at most ${MAX_SLUG_LENGTH} characters.`;
  if (!SLUG_PATTERN.test(slug)) {
    return "Slug may only use lowercase letters, numbers and single hyphens between them.";
  }
  if (RESERVED_SLUGS.has(slug)) return `"${slug}" is reserved by the plugin. Choose another slug.`;
  return null;
}

/**
 * Checks a definition sent by the admin panel. Returns `{ errors }` or the clean `data` to save.
 * Slug uniqueness is checked separately because it needs the database.
 */
function validateInput(strapi, input) {
  const errors = [];
  const body = input && typeof input === "object" ? input : {};

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2) errors.push("Name must be at least 2 characters.");
  if (name.length > MAX_NAME_LENGTH) errors.push(`Name must be at most ${MAX_NAME_LENGTH} characters.`);

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const slugError = validateSlugFormat(slug);
  if (slugError) errors.push(slugError);

  const uid = body.selectedContentType && body.selectedContentType.uid;
  if (!isAllowedContentType(strapi, uid)) {
    errors.push(`Content type "${uid}" may not be exposed by a custom API.`);
    return { errors };
  }

  const { table, issues } = normalizeStructure(strapi, uid, body.structure);
  errors.push(...issues);
  if (issues.length === 0 && !isNonEmpty(table)) errors.push("Select at least one field.");

  if (errors.length > 0) return { errors };

  return {
    errors: [],
    data: {
      name,
      slug,
      selectedContentType: { uid, displayName: strapi.getModel(uid).info.displayName },
      structure: { populate: [table] },
    },
  };
}

module.exports = {
  MAX_DEPTH,
  isAllowedContentType,
  describeContentTypes,
  normalizeStructure,
  resolveDefinition,
  toQuery,
  filterableFields,
  countSelected,
  validateSlugFormat,
  validateInput,
};
