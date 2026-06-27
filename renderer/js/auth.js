// Login / registration page logic.
(async function () {
  await API.init();
  // If already logged in, skip straight to the app.
  if (API.token()) {
    try { await API.get('/api/me'); location.href = 'app.html'; return; } catch (_) { API.clearToken(); }
  }

  let mode = 'login';
  const form = document.getElementById('authForm');
  const err = document.getElementById('authError');
  const submitBtn = document.getElementById('submitBtn');
  const regOnly = document.querySelectorAll('.reg-only');

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      mode = tab.dataset.tab;
      regOnly.forEach(el => el.style.display = mode === 'register' ? 'block' : 'none');
      submitBtn.textContent = mode === 'register' ? 'Create account' : 'Sign in';
      err.textContent = '';
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;
    const displayName = document.getElementById('displayName').value.trim();
    try {
      const path = mode === 'register' ? '/api/register' : '/api/login';
      const data = await API.post(path, { username, password, displayName });
      API.setToken(data.token);
      location.href = 'app.html';
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
})();
