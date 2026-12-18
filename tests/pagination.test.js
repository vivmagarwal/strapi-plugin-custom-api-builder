'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePagination } = require('../server/utils/paginationUtils');

const options = { defaultPageSize: 25, maxPageSize: 100, minPageSize: 1 };

test('page and pageSize become an exact start offset', () => {
  assert.deepEqual(parsePagination({ page: '3', pageSize: '10' }, options), { page: 3, pageSize: 10, start: 20 });
  assert.deepEqual(parsePagination({}, options), { page: 1, pageSize: 25, start: 0 });
});

test('offset and limit keep the exact offset', () => {
  assert.deepEqual(parsePagination({ offset: '5', limit: '2' }, options), { page: 3, pageSize: 2, start: 5 });
});

test('limits are clamped, never zero or above the maximum', () => {
  assert.equal(parsePagination({ offset: '10', limit: '0' }, options).pageSize, 1);
  assert.equal(parsePagination({ pageSize: '5000' }, options).pageSize, 100);
});
