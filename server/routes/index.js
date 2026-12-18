"use strict";

/**
 * All routes live under /custom-api.
 *
 * Builder routes are for the admin panel only: they need an admin session (Strapi's
 * default for plugin routes) and the matching permission from
 * Settings > Administration panel > Roles > Plugins > Custom API.
 *
 * Only the custom APIs themselves (GET /:slug and GET /:slug/filters) are public.
 * They are read-only and serve published, non-private fields of the selected content type.
 */

const canDo = (action) => ({
  policies: [
    "admin::isAuthenticatedAdmin",
    { name: "admin::hasPermissions", config: { actions: [`plugin::custom-api.${action}`] } },
  ],
});

module.exports = [
  // Builder (admin panel only). These must stay above the public "/:slug" routes.
  { method: "GET", path: "/find", handler: "customApiControllers.find", config: canDo("read") },
  { method: "GET", path: "/find/:id", handler: "customApiControllers.findById", config: canDo("read") },
  { method: "GET", path: "/content-types", handler: "customApiControllers.findContentTypes", config: canDo("read") },
  { method: "GET", path: "/validate-slug/:slug", handler: "customApiControllers.validateSlug", config: canDo("read") },
  // The preview controller also checks for the create or update permission.
  { method: "POST", path: "/preview", handler: "customApiControllers.preview", config: canDo("read") },
  { method: "POST", path: "/create", handler: "customApiControllers.create", config: canDo("create") },
  { method: "PUT", path: "/update/:id", handler: "customApiControllers.update", config: canDo("update") },
  { method: "DELETE", path: "/delete/:id", handler: "customApiControllers.delete", config: canDo("delete") },

  // Public, read-only.
  {
    method: "GET",
    path: "/:slug/filters",
    handler: "customApiControllers.getFilterDocumentation",
    config: { auth: false },
  },
  {
    method: "GET",
    path: "/:slug",
    handler: "customApiControllers.findCustomAPIDataBySlug",
    config: { auth: false },
  },
];
