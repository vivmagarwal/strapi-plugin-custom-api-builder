'use strict';

// Admin permissions shown under Settings > Roles > Plugins > Custom API.
// Super Admins get them automatically; other roles get them only when granted.
const actions = [
  { section: 'plugins', displayName: 'Read', uid: 'read', pluginName: 'custom-api' },
  { section: 'plugins', displayName: 'Create', uid: 'create', pluginName: 'custom-api' },
  { section: 'plugins', displayName: 'Update', uid: 'update', pluginName: 'custom-api' },
  { section: 'plugins', displayName: 'Delete', uid: 'delete', pluginName: 'custom-api' },
];

module.exports = async ({ strapi }) => {
  await strapi.service('admin::permission').actionProvider.registerMany(actions);
};
