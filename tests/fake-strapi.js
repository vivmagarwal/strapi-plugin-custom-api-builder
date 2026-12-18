'use strict';

// A small stand-in for the parts of `strapi` that server/utils/definition.js reads.
const contentTypes = {
  'api::book.book': {
    uid: 'api::book.book',
    kind: 'collectionType',
    info: { displayName: 'Book' },
    options: { draftAndPublish: true },
    attributes: {
      documentId: { type: 'string' },
      title: { type: 'string' },
      price: { type: 'decimal' },
      internalCode: { type: 'string', private: true },
      cover: { type: 'media' },
      seo: { type: 'component', component: 'shared.seo' },
      blocks: { type: 'dynamiczone', components: ['shared.seo'] },
      author: { type: 'relation', relation: 'manyToOne', target: 'api::author.author' },
      owner: { type: 'relation', relation: 'manyToOne', target: 'plugin::users-permissions.user' },
      createdBy: { type: 'relation', relation: 'oneToOne', target: 'admin::user', private: true },
    },
  },
  'api::author.author': {
    uid: 'api::author.author',
    kind: 'collectionType',
    info: { displayName: 'Author' },
    options: { privateAttributes: ['phone'] },
    attributes: {
      name: { type: 'string' },
      phone: { type: 'string' },
      secretNote: { type: 'string', private: true },
      books: { type: 'relation', relation: 'oneToMany', target: 'api::book.book' },
    },
  },
  'api::homepage.homepage': {
    uid: 'api::homepage.homepage',
    kind: 'singleType',
    info: { displayName: 'Homepage' },
    attributes: { title: { type: 'string' } },
  },
  'plugin::users-permissions.user': {
    uid: 'plugin::users-permissions.user',
    kind: 'collectionType',
    info: { displayName: 'User' },
    attributes: { email: { type: 'email' }, password: { type: 'password', private: true } },
  },
  'admin::user': {
    uid: 'admin::user',
    kind: 'collectionType',
    info: { displayName: 'User' },
    attributes: { email: { type: 'email' }, password: { type: 'password', private: true } },
  },
};

function createFakeStrapi({ globalPrivate = [] } = {}) {
  return {
    contentTypes,
    getModel: (uid) => contentTypes[uid],
    config: { get: (key, fallback) => (key === 'api.responses.privateAttributes' ? globalPrivate : fallback) },
  };
}

module.exports = { createFakeStrapi };
