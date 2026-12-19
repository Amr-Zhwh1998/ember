export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function call(method, url, body, raw) {
  const res = await fetch('/api' + url, {
    method, credentials: 'same-origin',
    headers: { 'X-Ember': '1', ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'application/octet-stream' } : {}) },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth') && url !== '/me') window.dispatchEvent(new Event('ember:signedout'));
    throw new ApiError(data?.error || 'Something went wrong. Please try again.', res.status);
  }
  return data;
}
export const api = {
  get: (u) => call('GET', u),
  post: (u, b = {}) => call('POST', u, b),
  put: (u, b) => call('PUT', u, b),
  patch: (u, b) => call('PATCH', u, b),
  del: (u, b = {}) => call('DELETE', u, b),
  upload: (blob) => call('POST', '/upload', blob, true),
};
