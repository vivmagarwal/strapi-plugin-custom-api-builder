'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeStrapi } = require('./fake-strapi');
const {
  isAllowedContentType,
  describeContentTypes,
  resolveDefinition,
  toQuery,
  validateInput,
  validateSlugFormat,
} = require('../server/utils/definition');

const strapi = createFakeStrapi();
const item = (name) => ({ name, selected: true });
const bookInput = (root, extra = {}) => ({
  name: 'Books',
  slug: 'books',
  selectedContentType: { uid: 'api::book.book' },
  structure: { populate: [{ table: 'Book', fields: [], media: [], components: [], dynamiczones: [], populate: [], ...root }] },
  ...extra,
});

test('only collection types made in the project may be exposed', () => {
  assert.equal(isAllowedContentType(strapi, 'api::book.book'), true);
  assert.equal(isAllowedContentType(strapi, 'api::homepage.homepage'), false);
  assert.equal(isAllowedContentType(strapi, 'plugin::users-permissions.user'), false);
  assert.equal(isAllowedContentType(strapi, 'admin::user'), false);
  assert.equal(isAllowedContentType(strapi, 'api::missing.missing'), false);
  assert.equal(isAllowedContentType(strapi, { uid: 'api::book.book' }), false);
});

test('rejects the definition from the security report (users-permissions user)', () => {
  const { errors } = validateInput(strapi, {
    name: 'leakpoc',
    slug: 'leakpoc',
    selectedContentType: { uid: 'plugin::users-permissions.user', displayName: 'User' },
    structure: { fields: [{ name: { name: 'email' }, selected: true }, { name: { name: 'password' }, selected: true }] },
  });
  assert.ok(errors.some((e) => e.includes('plugin::users-permissions.user')));
});

test('rejects admin users', () => {
  const { errors } = validateInput(strapi, { ...bookInput({}), selectedContentType: { uid: 'admin::user' } });
  assert.ok(errors.some((e) => e.includes('admin::user')));
});

test('rejects private fields, including privateAttributes and the global list', () => {
  assert.ok(validateInput(strapi, bookInput({ fields: [item('internalCode')] })).errors.length > 0);
  const viaRelation = bookInput({ populate: [{ table: 'author', fields: [item('phone')] }] });
  assert.ok(validateInput(strapi, viaRelation).errors.some((e) => e.includes('author.phone')));
  const strict = createFakeStrapi({ globalPrivate: ['price'] });
  assert.ok(validateInput(strict, bookInput({ fields: [item('price')] })).errors.some((e) => e.includes('price')));
});

test('rejects relations to content types that may not be exposed', () => {
  for (const relation of ['owner', 'createdBy']) {
    const { errors } = validateInput(strapi, bookInput({ fields: [item('title')], populate: [{ table: relation, fields: [item('email')] }] }));
    assert.ok(errors.some((e) => e.includes(`"${relation}"`)), relation);
  }
});

test('rejects field names that are not strings', () => {
  const { errors } = validateInput(strapi, bookInput({ fields: [{ name: { name: 'title' }, selected: true }] }));
  assert.ok(errors.length > 0);
});

test('rejects bad and reserved slugs', () => {
  assert.equal(validateSlugFormat('book-list'), null);
  for (const slug of ['', 'Book', 'a--b', '-a', 'a b', 'find', 'create', 'content-types', 'x'.repeat(101)]) {
    assert.ok(validateSlugFormat(slug), JSON.stringify(slug));
  }
});

test('accepts a valid definition and saves only what was selected', () => {
  const { errors, data } = validateInput(
    strapi,
    bookInput({
      fields: [item('id'), item('title'), { name: 'price', selected: false }],
      media: [item('cover')],
      populate: [
        { table: 'author', fields: [item('name')], populate: [] },
        { table: 'owner', fields: [{ name: 'email', selected: false }] },
      ],
    }),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(data.selectedContentType, { uid: 'api::book.book', displayName: 'Book' });
  const root = data.structure.populate[0];
  assert.deepEqual(root.fields.map((f) => f.name), ['id', 'title']);
  assert.deepEqual(root.populate.map((t) => t.table), ['author']);
});

test('requires at least one selected field', () => {
  assert.ok(validateInput(strapi, bookInput({})).errors.includes('Select at least one field.'));
});

test('builds Document Service params from a stored definition', () => {
  const definition = bookInput({
    fields: [item('title'), item('internalCode')],
    media: [item('cover')],
    components: [item('seo')],
    dynamiczones: [item('blocks')],
    populate: [
      { table: 'author', fields: [item('name'), item('secretNote')], populate: [{ table: 'books', fields: [item('title')] }] },
      { table: 'owner', fields: [item('email'), item('password')] },
    ],
  });
  const resolved = resolveDefinition(strapi, definition);
  assert.equal(resolved.error, undefined);
  assert.equal(resolved.issues.length, 3);
  assert.deepEqual(toQuery(resolved.table), {
    fields: ['title'],
    populate: {
      cover: true,
      seo: true,
      blocks: true,
      author: { fields: ['name'], populate: { books: { fields: ['title'] } } },
    },
  });
});

test('refuses to serve a stored definition over a forbidden content type', () => {
  const resolved = resolveDefinition(strapi, { selectedContentType: { uid: 'admin::user' }, structure: {} });
  assert.ok(resolved.error);
});

test('stops at the maximum relation depth', () => {
  let table = { table: 'books', fields: [item('title')] };
  // Book -> author -> books -> author ... (9 levels), alternating so every step is a real relation.
  for (let i = 0; i < 9; i += 1) {
    table = { table: i % 2 === 0 ? 'author' : 'books', fields: [item(i % 2 === 0 ? 'name' : 'title')], populate: [table] };
  }
  const resolved = resolveDefinition(strapi, bookInput({ populate: [table] }));
  let depth = 0;
  let node = resolved.table;
  while (node.populate.length > 0) {
    node = node.populate[0];
    depth += 1;
  }
  assert.equal(depth, 5);
  assert.ok(resolved.issues.some((e) => e.includes('deeper than 5')));
});

test('the field picker never offers private fields or forbidden relations', () => {
  const book = describeContentTypes(strapi).find((ct) => ct.uid === 'api::book.book');
  assert.deepEqual(describeContentTypes(strapi).map((ct) => ct.uid), ['api::author.author', 'api::book.book']);
  assert.equal(book.attributes.internalCode, undefined);
  assert.equal(book.attributes.owner, undefined);
  assert.equal(book.attributes.createdBy, undefined);
  assert.equal(book.attributes.author.kind, 'relation');
  assert.equal(book.attributes.id.kind, 'fields');
});
