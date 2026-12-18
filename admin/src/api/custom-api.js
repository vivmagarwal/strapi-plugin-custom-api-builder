import { getFetchClient } from '@strapi/strapi/admin';

// getFetchClient adds the admin session token. It returns { data, status, headers }.
const client = () => getFetchClient();

const customApiRequest = {
  getAllCustomApis: async () => (await client().get('/custom-api/find')).data,

  getCustomApiById: async (id) => (await client().get(`/custom-api/find/${encodeURIComponent(id)}`)).data,

  addCustomApi: async (body) => (await client().post('/custom-api/create', { data: body })).data,

  updateCustomApi: async (id, body) =>
    (await client().put(`/custom-api/update/${encodeURIComponent(id)}`, { data: body })).data,

  deleteCustomApi: async (id) => (await client().del(`/custom-api/delete/${encodeURIComponent(id)}`)).data,

  getAllContentTypes: async () => (await client().get('/custom-api/content-types')).data,

  preview: async (body) => (await client().post('/custom-api/preview', { data: body })).data,

  validateSlug: async (slug, excludeId = null) => {
    const query = excludeId ? `?excludeId=${encodeURIComponent(excludeId)}` : '';
    return (await client().get(`/custom-api/validate-slug/${encodeURIComponent(slug)}${query}`)).data;
  },
};

export default customApiRequest;
