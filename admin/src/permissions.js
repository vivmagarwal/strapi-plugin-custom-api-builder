// Admin permissions registered by the server (server/bootstrap.js).
const action = (name) => [{ action: `plugin::custom-api.${name}`, subject: null }];

export const PERMISSIONS = {
  read: action('read'),
  create: action('create'),
  update: action('update'),
  delete: action('delete'),
};
