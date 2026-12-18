'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const routes = require('../server/routes');

const PUBLIC = new Set(['GET /:slug', 'GET /:slug/filters']);

test('only the custom API read routes are public', () => {
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    if (PUBLIC.has(key)) {
      assert.equal(route.method, 'GET', key);
      assert.equal(route.config.auth, false, key);
      continue;
    }
    assert.notEqual(route.config && route.config.auth, false, `${key} must require an admin session`);
    const permission = route.config.policies.find((policy) => policy.name === 'admin::hasPermissions');
    assert.ok(permission, `${key} must check an admin permission`);
    assert.match(permission.config.actions[0], /^plugin::custom-api\.(read|create|update|delete)$/);
  }
});

test('builder routes are registered before the public catch-all', () => {
  const catchAll = routes.findIndex((route) => route.path === '/:slug');
  assert.equal(catchAll, routes.length - 1);
});
