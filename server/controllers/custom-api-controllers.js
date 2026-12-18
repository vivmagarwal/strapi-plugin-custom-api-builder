"use strict";

const {
  describeContentTypes,
  resolveDefinition,
  toQuery,
  filterableFields,
  countSelected,
  validateSlugFormat,
  validateInput,
} = require("../utils/definition");
const { parseFilters, findInvalidFilterValues, buildFilterDocumentation } = require("../utils/filterUtils");
const { parseSort, buildSortDocumentation } = require("../utils/sortUtils");
const {
  parsePagination,
  calculatePaginationMeta,
  buildPaginationDocumentation,
} = require("../utils/paginationUtils");

const PAGINATION = { defaultPageSize: 25, maxPageSize: 100, minPageSize: 1 };

// Errors Strapi throws for query values of the wrong type: the caller's mistake, not the server's.
const BAD_INPUT_ERRORS = new Set([
  "ValidationError", "InvalidDateFormat", "InvalidDatetimeFormat", "InvalidTimeFormat", "InvalidBooleanFormat",
]);
const PREVIEW_PAGE_SIZE = 3;

const service = () => strapi.plugin("custom-api").service("customApiServices");

const getBody = (ctx) => (ctx.request.body && ctx.request.body.data) || ctx.request.body;

// Runs a resolved definition through the Document Service and Strapi's content API
// output sanitizer, which removes private and password fields at every level.
async function runQuery(resolved, { filters, sort, start, limit }) {
  const model = strapi.getModel(resolved.uid);
  const documents = strapi.documents(resolved.uid);
  // Never serve drafts. Always ask for "published", even when the main type has no Draft & Publish:
  // without it Strapi defaults to "draft", and that applies to every populated relation too.
  // Strapi's own REST API does the same. The Document Service pages with start/limit.
  const [entries, total] = await Promise.all([
    documents.findMany({ ...toQuery(resolved.table), filters, sort, start, limit, status: "published" }),
    documents.count({ filters, status: "published" }),
  ]);
  const data = await strapi.contentAPI.sanitize.output(entries, model);
  return { data, total };
}

// Adds a list of problems to each definition so the admin panel can flag the ones that need attention.
function withIssues(definition) {
  const resolved = resolveDefinition(strapi, definition);
  const issues = resolved.error ? [resolved.error] : [...resolved.issues];
  // Slugs saved by older versions may now collide with a builder route (for example "find").
  const slugError = validateSlugFormat(definition.slug);
  if (slugError) issues.push(slugError);
  return {
    ...definition,
    fieldCount: resolved.table ? countSelected(resolved.table) : 0,
    issues,
  };
}

async function checkSlugAvailable(slug, excludeDocumentId) {
  return !(await service().isSlugTaken(slug, excludeDocumentId));
}

module.exports = {
  // ---- Admin panel: needs an admin session and a Custom API permission (see routes) ----

  async find(ctx) {
    const definitions = await service().find();
    ctx.body = definitions.map(withIssues);
  },

  async findById(ctx) {
    const definition = await service().findById(ctx.params.id);
    if (!definition) return ctx.notFound("Custom API not found.");
    ctx.body = withIssues(definition);
  },

  async findContentTypes(ctx) {
    ctx.body = describeContentTypes(strapi);
  },

  async validateSlug(ctx) {
    const { slug } = ctx.params;
    const formatError = validateSlugFormat(slug);
    const isUnique = formatError ? true : await checkSlugAvailable(slug, ctx.query.excludeId);
    ctx.body = {
      slug,
      isValid: !formatError,
      isUnique,
      error: formatError || (isUnique ? null : "Another custom API already uses this slug."),
    };
  },

  async preview(ctx) {
    // A preview reads real data, so it needs the right to create or change a custom API.
    const ability = ctx.state.userAbility;
    if (!ability.can("plugin::custom-api.create") && !ability.can("plugin::custom-api.update")) {
      return ctx.forbidden();
    }
    const body = getBody(ctx) || {};
    // Name and slug do not affect the data, so fixed values keep their rules out of the preview.
    const { errors, data } = validateInput(strapi, { ...body, name: "Preview", slug: "preview-only" });
    if (errors.length > 0) return ctx.badRequest("The custom API is not valid.", { errors });

    const resolved = resolveDefinition(strapi, data);
    const { data: entries, total } = await runQuery(resolved, { start: 0, limit: PREVIEW_PAGE_SIZE });
    ctx.body = { data: entries, meta: { total, shown: entries.length } };
  },

  async create(ctx) {
    const { errors, data } = validateInput(strapi, getBody(ctx));
    if (errors.length > 0) return ctx.badRequest("The custom API is not valid.", { errors });
    if (!(await checkSlugAvailable(data.slug))) {
      return ctx.badRequest("Another custom API already uses this slug.", { errors: ["Slug is taken."] });
    }
    ctx.body = withIssues(await service().create(data));
  },

  async update(ctx) {
    const { id } = ctx.params;
    const existing = await service().findById(id);
    if (!existing) return ctx.notFound("Custom API not found.");

    const { errors, data } = validateInput(strapi, getBody(ctx));
    if (errors.length > 0) return ctx.badRequest("The custom API is not valid.", { errors });
    if (!(await checkSlugAvailable(data.slug, id))) {
      return ctx.badRequest("Another custom API already uses this slug.", { errors: ["Slug is taken."] });
    }
    ctx.body = withIssues(await service().update(id, data));
  },

  async delete(ctx) {
    const { id } = ctx.params;
    const existing = await service().findById(id);
    if (!existing) return ctx.notFound("Custom API not found.");
    await service().delete(id);
    ctx.body = { documentId: id };
  },

  // ---- Public: the custom APIs themselves (read-only) ----

  async findCustomAPIDataBySlug(ctx) {
    const { slug } = ctx.params;
    const resolved = await resolvePublic(slug);
    if (!resolved) return ctx.notFound("Custom API not found.");

    const fields = filterableFields(strapi, resolved.uid, resolved.table);
    const filters = parseFilters(ctx.query, fields);
    const filterErrors = findInvalidFilterValues(filters, fields);
    if (filterErrors.length > 0) return ctx.badRequest("Invalid filter value.", { errors: filterErrors });
    const sort = parseSort(ctx.query, fields);
    const { page, pageSize, start } = parsePagination(ctx.query, PAGINATION);

    try {
      const { data, total } = await runQuery(resolved, {
        filters,
        sort: Array.isArray(sort) && sort.length > 0 ? sort : undefined,
        start,
        limit: pageSize,
      });
      ctx.body = { data, meta: calculatePaginationMeta({ page, pageSize }, total) };
    } catch (error) {
      // A filter value of the wrong type (for example ?price[$gt]=abc) is the caller's mistake.
      if (error && BAD_INPUT_ERRORS.has(error.name)) {
        return ctx.badRequest(`Invalid query: ${error.message}`);
      }
      strapi.log.error(`[custom-api] Failed to serve "${slug}": ${error.message}`);
      ctx.throw(500, "Failed to fetch data.");
    }
  },

  async getFilterDocumentation(ctx) {
    const { slug } = ctx.params;
    const resolved = await resolvePublic(slug);
    if (!resolved) return ctx.notFound("Custom API not found.");

    const fields = filterableFields(strapi, resolved.uid, resolved.table);
    ctx.body = {
      slug,
      apiEndpoint: `/custom-api/${slug}`,
      filterDocumentation: buildFilterDocumentation(fields),
      sortDocumentation: buildSortDocumentation(fields),
      paginationDocumentation: buildPaginationDocumentation(PAGINATION),
    };
  },
};

// Loads a definition for public use. Returns null when it does not exist or must not be served.
async function resolvePublic(slug) {
  const definition = await service().findBySlug(slug);
  if (!definition) return null;

  const resolved = resolveDefinition(strapi, definition);
  if (resolved.error) {
    strapi.log.warn(`[custom-api] Refused to serve "${slug}": ${resolved.error}`);
    return null;
  }
  if (resolved.issues.length > 0) {
    strapi.log.debug(`[custom-api] "${slug}" skipped parts of its definition: ${resolved.issues.join(" ")}`);
  }
  return resolved;
}
