"use strict";

const UID = "plugin::custom-api.custom-api";

module.exports = ({ strapi }) => ({
  async find(query = {}) {
    return strapi.documents(UID).findMany({ sort: { createdAt: "desc" }, ...query });
  },

  async findById(documentId) {
    return strapi.documents(UID).findOne({ documentId });
  },

  async findBySlug(slug) {
    return strapi.documents(UID).findFirst({ filters: { slug } });
  },

  async isSlugTaken(slug, excludeDocumentId) {
    const existing = await strapi.documents(UID).findMany({ filters: { slug }, fields: ["documentId"] });
    return existing.some((item) => item.documentId !== excludeDocumentId);
  },

  async create(data) {
    return strapi.documents(UID).create({ data });
  },

  async update(documentId, data) {
    return strapi.documents(UID).update({ documentId, data });
  },

  async delete(documentId) {
    return strapi.documents(UID).delete({ documentId });
  },
});
