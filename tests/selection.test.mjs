// Admin-side conversion between the editor's selected paths and the stored structure.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  structureToSelection,
  selectionToStructure,
  defaultSelection,
  relationPathsOf,
} from '../admin/src/utils/selection.js';

const schemas = {
  'api::book.book': {
    uid: 'api::book.book',
    displayName: 'Book',
    attributes: {
      id: { kind: 'fields', type: 'integer' },
      title: { kind: 'fields', type: 'string' },
      cover: { kind: 'media', type: 'media' },
      author: { kind: 'relation', type: 'relation', target: 'api::author.author' },
    },
  },
  'api::author.author': {
    uid: 'api::author.author',
    displayName: 'Author',
    attributes: { name: { kind: 'fields', type: 'string' } },
  },
};

test('round-trips a selection through the stored structure', () => {
  const selection = new Set(['title', 'cover', 'author.name']);
  const structure = selectionToStructure(selection, schemas, 'api::book.book');
  assert.equal(structure.populate[0].table, 'Book');
  assert.deepEqual(structure.populate[0].populate[0].fields, [{ name: 'name', selected: true }]);
  assert.deepEqual([...structureToSelection(structure, schemas, 'api::book.book')].sort(), ['author.name', 'cover', 'title']);
});

test('reads structures saved by version 2.2.0 and drops fields that no longer exist', () => {
  const old = {
    populate: [{
      table: 'Book',
      fields: [{ name: 'id', selected: true }, { name: 'title', selected: false }, { name: 'removedField', selected: true }],
      media: [{ name: 'cover', selected: true }],
      components: [],
      dynamiczones: [],
      populate: [{ table: 'author', fields: [{ name: 'name', selected: true }], media: [], components: [], dynamiczones: [] }],
    }],
  };
  assert.deepEqual([...structureToSelection(old, schemas, 'api::book.book')].sort(), ['author.name', 'cover', 'id']);
});

test('starts with every plain field and opens relations that hold a selection', () => {
  assert.deepEqual([...defaultSelection(schemas, 'api::book.book')], ['id', 'title']);
  assert.deepEqual([...relationPathsOf(new Set(['author.name', 'title']))], ['author']);
});
