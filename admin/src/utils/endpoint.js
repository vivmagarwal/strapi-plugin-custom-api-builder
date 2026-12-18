// Full public URL of a custom API.
export function endpointUrl(slug) {
  const base = (typeof window !== 'undefined' && window.strapi && window.strapi.backendURL) || window.location.origin;
  return `${base.replace(/\/$/, '')}/custom-api/${slug}`;
}

export async function copyText(text) {
  await navigator.clipboard.writeText(text);
}
