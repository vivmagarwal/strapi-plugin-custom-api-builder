'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFilters } = require('../server/utils/filterUtils');

const fields = [{ name: 'title', type: 'string' }, { name: 'price', type: 'decimal' }];

test('reads operator filters as Koa parses them', () => {
  assert.deepEqual(parseFilters({ price: { $gt: '10' } }, fields), { price: { $gt: 10 } });
  assert.deepEqual(parseFilters({ filters: { title: { $containsi: 'cheap' } } }, fields), { title: { $containsi: 'cheap' } });
  assert.deepEqual(parseFilters({ title: 'Cheap Book' }, fields), { title: { $eq: 'Cheap Book' } });
  assert.deepEqual(parseFilters({ title: ['a', 'b'] }, fields), { title: { $in: ['a', 'b'] } });
});

test('ignores fields that were not selected, unknown operators and nested values', () => {
  assert.deepEqual(parseFilters({ password: { $startsWith: '$2a' } }, fields), {});
  assert.deepEqual(parseFilters({ filters: { password: 'x' } }, fields), {});
  assert.deepEqual(parseFilters({ price: { $where: '1' } }, fields), {});
  assert.deepEqual(parseFilters({ price: { $gt: { x: '1' } } }, fields), {});
  assert.deepEqual(parseFilters({ page: '2', sort: 'title' }, [...fields, { name: 'page' }, { name: 'sort' }]), {});
});

test('short form works for fields named like Strapi params that the plugin does not use', () => {
  const withStatus = [...fields, { name: 'status', type: 'string' }];
  assert.deepEqual(parseFilters({ status: { $ne: 'draft' } }, withStatus), { status: { $ne: 'draft' } });
});

test('flags values that do not fit a number field', () => {
  const { findInvalidFilterValues } = require('../server/utils/filterUtils');
  assert.deepEqual(findInvalidFilterValues(parseFilters({ price: { $gt: '10' } }, fields), fields), []);
  assert.deepEqual(findInvalidFilterValues(parseFilters({ price: { $in: '1,2' } }, fields), fields), []);
  assert.deepEqual(findInvalidFilterValues(parseFilters({ price: { $null: 'true' } }, fields), fields), []);
  assert.equal(findInvalidFilterValues(parseFilters({ price: { $gt: 'abc' } }, fields), fields).length, 1);
  assert.equal(findInvalidFilterValues(parseFilters({ price: 'true' }, fields), fields).length, 1);
  assert.deepEqual(findInvalidFilterValues(parseFilters({ title: 'abc' }, fields), fields), []);
});
