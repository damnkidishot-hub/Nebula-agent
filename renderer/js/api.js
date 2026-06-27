// Lightweight API client shared by all renderer scripts.
const API = (() => {
  let base = window.__API_BASE__ || 'http://127.0.0.1:3000';
  const token = () => localStorage.getItem('nebula_token');

  async function init() {
    if (window.nebula?.getApiBase) base = await window.nebula.getApiBase();
  }

  function headers(json = true) {
    const h = {};
    if (json) h['Content-Type'] = 'application/json';
    const t = token();
    if (t) h.Authorization = 'Bearer ' + t;
    return h;
  }

  async function req(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: headers(),
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  return {
    init,
    base: () => base,
    token,
    get: (p) => req('GET', p),
    post: (p, b) => req('POST', p, b),
    patch: (p, b) => req('PATCH', p, b),
    del: (p) => req('DELETE', p),
    setToken: (t) => localStorage.setItem('nebula_token', t),
    clearToken: () => localStorage.removeItem('nebula_token')
  };
})();
