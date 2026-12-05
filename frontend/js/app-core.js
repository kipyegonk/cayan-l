// App Core  state, auth, routing, render shell 
// App State 
const app = {
  state: {
    page: 'auth', authMode: 'login',
    user: JSON.parse(localStorage.getItem('user')) || null,
    view: 'dashboard', loading: true, toast: null,
    company: {}, catalog: [], clients: [], quotes: [], users: [],
    editQuote: null,
  },

  notify(msg, type = 'success') {
    this.state.toast = { msg, type };
    this.render();
    setTimeout(() => { this.state.toast = null; this.render(); }, 3200);
  },
  // Check if current user has permission for module+action
  hasPermission(module, action) {
    const user = this.state.user;
    if (!user) return false;
    if (user.role === 'admin') return true;
    const perms = user.permissions || {};
    return !!(perms[module] && perms[module][action]);
  },

  // Map view names to modules
  viewModule(view) {
    const map = {
      quotes: 'quotes', newquote: 'quotes',
      catalog: 'catalog', clients: 'clients',
      settings: 'settings', users: 'users',
      dashboard: null,
      audit: null,
    };
    return map[view] || null;
  },

  setView(view) {
    // Load audit logs when switching to audit tab
    if (view === 'audit') {
      this.state.view = 'audit';
      this.render();
      this.loadAuditLogs();
      return;
    }
    // Check permission before switching view
    const moduleMap = { quotes:'quotes', newquote:'quotes', catalog:'catalog', clients:'clients', settings:'settings', users:'users' };
    const module = moduleMap[view] || null;
    if (module && !this.hasPermission(module, 'view')) {
      this.notify('You do not have permission to access this section', 'error');
      return;
    }
    this.state.view = view;
    this.render();
  },

  async handleLogin(email, password) {
    const result = await API.auth.login(email, password);
    if (result.success && result.two_factor) { this.showTwoFactor(result.challenge, result.email_hint); return; }
    if (result.success) {
      localStorage.setItem('auth_token', result.token);
      localStorage.setItem('user', JSON.stringify(result.user));
      localStorage.setItem('cayan_current_user', JSON.stringify(result.user));
      localStorage.setItem('login_time', Date.now().toString());
      this.state.user = result.user;
      this.state.page = 'app';
      if (result.user && result.user.must_change_password) { this.showForcedPasswordChange(); return; }
      this.loadAppData();
      this.render();
    } else { this.notify(result.error || 'Invalid email or password', 'error'); }
  },

  completeLogin(result) {
    localStorage.setItem('auth_token', result.token);
    localStorage.setItem('user', JSON.stringify(result.user));
    localStorage.setItem('cayan_current_user', JSON.stringify(result.user));
    localStorage.setItem('login_time', Date.now().toString());
    this.state.user = result.user;
    this.state.page = 'app';
    if (result.user && result.user.must_change_password) { this.showForcedPasswordChange(); return; }
    this.loadAppData();
    this.render();
  },

  showTwoFactor(challenge, hint) {
    if (document.getElementById('two-fa-overlay')) return;
    const el = document.createElement('div');
    el.id = 'two-fa-overlay';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(20,0,5,.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
    el.innerHTML = `
      <div style="background:#fff;border-radius:12px;max-width:380px;width:100%;padding:28px;">
        <h2 style="margin:0 0 6px;color:#760014;">Check your email</h2>
        <p style="margin:0 0 16px;font-size:13px;color:#6B7280;">We sent a 6-digit code to <strong id="tf-hint"></strong>. It expires in 10 minutes.</p>
        <input id="tf-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" class="input-field" style="width:100%;font-size:24px;letter-spacing:8px;text-align:center;margin-bottom:10px;">
        <div id="tf-error" style="color:#b42318;font-size:13px;min-height:18px;margin-bottom:8px;"></div>
        <button id="tf-submit" style="width:100%;padding:11px;background:#760014;color:#D0A95E;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Verify</button>
        <button id="tf-resend" type="button" style="width:100%;margin-top:8px;padding:8px;background:none;border:none;color:#760014;cursor:pointer;font-size:13px;">Resend code</button>
        <button id="tf-cancel" type="button" style="width:100%;padding:6px;background:none;border:none;color:#6B7280;cursor:pointer;font-size:12px;">Cancel</button>
      </div>`;
    document.body.appendChild(el);
    document.getElementById('tf-hint').textContent = hint || 'your email';

    let timer = null;
    const close = () => { clearInterval(timer); el.remove(); };
    const err = (m) => { document.getElementById('tf-error').textContent = m; };
    const expired = (m) => /sign in again/i.test(m || '');
    const codeInput = document.getElementById('tf-code');
    codeInput.focus();
    codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6); });
    codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.getElementById('tf-submit').click(); });
    document.getElementById('tf-cancel').onclick = close;

    const resendBtn = document.getElementById('tf-resend');
    let wait = 45;
    const tick = () => {
      if (wait > 0) { resendBtn.disabled = true; resendBtn.textContent = 'Resend code (' + wait + 's)'; wait--; }
      else { resendBtn.disabled = false; resendBtn.textContent = 'Resend code'; clearInterval(timer); }
    };
    const startCooldown = () => { wait = 45; clearInterval(timer); tick(); timer = setInterval(tick, 1000); };
    startCooldown();

    resendBtn.onclick = async () => {
      err('');
      const r = await API.request('auth/resend-code', 'POST', { challenge });
      if (!r || r.success === false) {
        const m = (r && r.error) || 'Could not resend the code.';
        err(m);
        if (expired(m)) setTimeout(close, 2500);
        return;
      }
      this.notify('A new code was sent');
      startCooldown();
    };

    document.getElementById('tf-submit').onclick = async () => {
      const code = codeInput.value.trim();
      if (!/^\d{6}$/.test(code)) return err('Enter the 6-digit code.');
      const btn = document.getElementById('tf-submit');
      btn.disabled = true; err('');
      const r = await API.request('auth/verify-code', 'POST', { challenge, code });
      btn.disabled = false;
      if (!r || r.success === false || !r.token) {
        const m = (r && r.error) || 'Could not verify the code.';
        err(m);
        if (expired(m)) setTimeout(close, 2500);
        return;
      }
      close();
      this.completeLogin(r);
    };
  },

  showForcedPasswordChange() {
    if (document.getElementById('force-pw-overlay')) return;
    const el = document.createElement('div');
    el.id = 'force-pw-overlay';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(20,0,5,.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
    el.innerHTML = `
      <div style="background:#fff;border-radius:12px;max-width:420px;width:100%;padding:28px;">
        <h2 style="margin:0 0 6px;color:#760014;">Set a new password</h2>
        <p style="margin:0 0 16px;font-size:13px;color:#6B7280;">For your security you must replace your temporary password before continuing.</p>
        <label style="font-size:12px;color:#555;">Temporary password</label>
        <input id="fp-current" type="password" autocomplete="current-password" class="input-field" style="margin:4px 0 12px;width:100%;">
        <label style="font-size:12px;color:#555;">New password (at least 10 characters)</label>
        <input id="fp-new" type="password" autocomplete="new-password" class="input-field" style="margin:4px 0 12px;width:100%;">
        <label style="font-size:12px;color:#555;">Confirm new password</label>
        <input id="fp-confirm" type="password" autocomplete="new-password" class="input-field" style="margin:4px 0 12px;width:100%;">
        <div id="fp-error" style="color:#b42318;font-size:13px;min-height:18px;margin-bottom:8px;"></div>
        <button id="fp-submit" style="width:100%;padding:11px;background:#760014;color:#D0A95E;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Save new password</button>
        <button id="fp-logout" type="button" style="width:100%;margin-top:8px;padding:8px;background:none;border:none;color:#6B7280;cursor:pointer;font-size:12px;">Sign out</button>
      </div>`;
    document.body.appendChild(el);
    const err = (m) => { document.getElementById('fp-error').textContent = m; };
    document.getElementById('fp-logout').onclick = () => { el.remove(); this.handleLogout(); };
    document.getElementById('fp-submit').onclick = async () => {
      const cur = document.getElementById('fp-current').value;
      const nw  = document.getElementById('fp-new').value;
      const cf  = document.getElementById('fp-confirm').value;
      if (!cur) return err('Enter your temporary password.');
      if (nw.length < 10) return err('The new password must be at least 10 characters.');
      if (nw !== cf) return err('The two new passwords do not match.');
      if (nw === cur) return err('The new password must be different from the temporary one.');
      const btn = document.getElementById('fp-submit');
      btn.disabled = true; err('');
      const r = await API.request('auth/change-password', 'POST', { current_password: cur, new_password: nw });
      btn.disabled = false;
      if (!r || r.success === false) return err((r && r.error) || 'Could not change the password.');
      if (this.state.user) this.state.user.must_change_password = false;
      try {
        const u = JSON.parse(localStorage.getItem('user') || 'null');
        if (u) {
          u.must_change_password = false;
          localStorage.setItem('user', JSON.stringify(u));
          localStorage.setItem('cayan_current_user', JSON.stringify(u));
        }
      } catch (e) {}
      el.remove();
      this.state.page = 'app';
      this.loadAppData();
      this.render();
      this.notify('Password updated');
    };
  },

  async handleRegister(name, email, password) {
    const result = await API.auth.register(name, email, password);
    if (result.success) {
      this.notify(result.message, 'success');
      this.state.authMode = 'login';
      this.render();
    } else { this.notify(result.error, 'error'); }
  },

  handleLogout() {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    this.state.user = null;
    this.state.page = 'auth';
    this.state.view = 'dashboard';
    this.render();
  },

  async loadAppData() {
    const isAdmin = this.state.user?.role === 'admin';
    const calls = [
      API.company.get(), API.catalog.getAll(), API.clients.getAll(),
      API.quotes.getAll(), API.stats.get(),
      isAdmin ? API.users.getAll() : Promise.resolve([]),
    ];
    const [company, catalog, clients, quotes, stats, users] = await Promise.all(calls);
    this.state.company = company || {};
    this.state.catalog = catalog || [];
    this.state.clients = clients || [];
    this.state.quotes = quotes || [];
    this.state.stats = stats || {};
    this.state.users = Array.isArray(users) ? users : [];
    this.state.loading = false;
    this.render();
  },

  render() {
    const el = document.getElementById('app');
    if (this.state.loading) {
      el.innerHTML = `<div class="loader"><div class="loader-content"><div class="loader-icon">📋</div><div class="loader-text">Loading QuoteSystem...</div></div></div>`;
      return;
    }
    if (this.state.page === 'auth') {
      el.innerHTML = this.renderAuth();
    } else {
      el.innerHTML = this.renderAppShell();
    }
    if (this.state.toast) {
      const t = document.createElement('div');
      t.className = `toast ${this.state.toast.type}`;
      t.innerHTML = `${this.state.toast.type === 'success' ? '✓' : '⚠'} ${this.state.toast.msg}`;
      el.appendChild(t);
    }
    this.bindEvents();
  }
};

// Expose to window for inline handlers (onclick="app.setView(...)")
try { window.app = app; } catch(e) { /* non-browser env */ }
// Populate edit quote form 
Object.assign(app, {
  populateEditQuote(quote) {
    // Update page title
    const title = document.querySelector('.page-title');
    if (title) title.textContent = `Edit Quote ${quote.number || ''}`;

    // Fill header fields
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    set('nq-client',  quote.client_id);
    set('nq-contact', quote.contact_person);
    set('nq-venue',   quote.venue);
    set('nq-guests',  quote.guests);
    set('nq-date',    quote.quote_date ? quote.quote_date.split('T')[0] : '');
    set('nq-vat',     quote.vat_rate != null ? quote.vat_rate : 16);
    set('nq-notes',   quote.notes);

    // Clear existing rows and populate with quote items
    const container = document.getElementById('nq-items-container');
    if (!container || !quote.items) return;
    container.innerHTML = '';

    let rowIdx = 1;
    (quote.items || []).forEach(item => {
      if (item.type === 'section') {
        container.insertAdjacentHTML('beforeend', this.renderNewQuoteItemRow(rowIdx++, 'section', { section: item.section }));
      } else if (item.type === 'subsection') {
        container.insertAdjacentHTML('beforeend', this.renderNewQuoteItemRow(rowIdx++, 'section', { section: item.subsection }));
      } else {
        container.insertAdjacentHTML('beforeend', this.renderNewQuoteItemRow(rowIdx++, 'item', {
          name:      item.name,
          qty:       item.qty,
          price:     item.unit_price,
        }));
      }
    });

    this.calcNewQuoteTotals();

    // Update save button text
    const saveBtn = document.getElementById('nq-save-btn');
    if (saveBtn) saveBtn.textContent = ' Update Quote';
  },
});