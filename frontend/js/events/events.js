// Events: Modal + all bindEvents handlers 

Object.assign(app, {
// Modal helper 
  showModal(title, bodyHtml, onConfirm, confirmLabel = 'Save') {
    const existing = document.getElementById('app-modal');
    if (existing) existing.remove();
    const m = document.createElement('div');
    m.id = 'app-modal';
    m.className = 'modal';
    m.innerHTML = `
      <div class="modal-content">
        <div class="modal-header">
          <h3 class="modal-title">${title}</h3>
          <button class="modal-close" id="modal-close-btn">✕</button>
        </div>
        <div id="modal-body">${bodyHtml}</div>
        <div class="form-actions">
          <button class="button secondary" id="modal-cancel-btn">Cancel</button>
          <button class="button green" id="modal-confirm-btn">${confirmLabel}</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    document.getElementById('modal-close-btn').onclick = close;
    document.getElementById('modal-cancel-btn').onclick = close;
    document.getElementById('modal-confirm-btn').onclick = () => onConfirm(m, close);
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
  },

  bindEvents() {
    // Delegated nav handler (attach once) — handles clicks even if per-item listeners miss
    if (!document.__app_nav_delegated) {
      document.__app_nav_delegated = true;
      document.addEventListener('click', (e) => {
        const btn = e.target.closest('.nav-item, [data-view]');
        if (!btn) return;
        const view = btn.dataset?.view;
        if (!view) return;
        try { this.setView(view); } catch(err) { if (window.app && typeof window.app.setView === 'function') window.app.setView(view); }
        document.getElementById('app-sidebar')?.classList.remove('open');
        document.getElementById('sidebar-backdrop')?.classList.remove('open');
      });
    }
    // Auth 
    document.querySelectorAll('.auth-tab, .auth-mode-btn').forEach(b => b.addEventListener('click', (e) => {
      this.state.authMode = e.currentTarget.dataset.mode; this.render();
    }));
    document.getElementById('auth-submit')?.addEventListener('click', async () => {
      const email = document.getElementById('auth-email')?.value;
      const password = document.getElementById('auth-password')?.value;
      if (this.state.authMode === 'login') {
        if (!email || !password) { this.notify('Enter email and password', 'error'); return; }
        await this.handleLogin(email, password);
      } else {
        const name = document.getElementById('reg-name')?.value;
        if (!name || !email || !password) { this.notify('All fields required', 'error'); return; }
        await this.handleRegister(name, email, password);
      }
    });

    // Hamburger menu toggle
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
      document.querySelector('.sidebar')?.classList.toggle('open');
      document.getElementById('sidebar-backdrop')?.classList.toggle('open');
    });
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
      document.querySelector('.sidebar')?.classList.remove('open');
      document.getElementById('sidebar-backdrop')?.classList.remove('open');
    });

    // Nav 
    document.querySelectorAll('.nav-item').forEach(b =>
      b.addEventListener('click', (e) => {
        this.setView(e.currentTarget.dataset.view);
        // Close sidebar on mobile after nav click
        document.querySelector('.sidebar')?.classList.remove('open');
        document.getElementById('sidebar-backdrop')?.classList.remove('open');
      }));
    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      try { await API.auth.logout(); } catch(e) {}
      this.handleLogout();
    });

    // Quote preview buttons 
    document.querySelectorAll('[data-preview-quote]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.previewQuote;
        const quote = await API.quotes.get(id);
        if (!quote.created_by) quote.created_by = this.state.user?.name || '';
        showQuotePreview(quote, this.state.company);
      });
    });

    // Quote status change dropdowns
    if (app.hasPermission('quotes','edit')) document.querySelectorAll('[data-status-quote]').forEach(sel => {
      sel.addEventListener('change', async (e) => {
        const id     = e.currentTarget.dataset.statusQuote;
        const status = e.currentTarget.value;
        const statusColor = { draft:'#6B7280', pending:'#D97706', accepted:'#059669', declined:'#DC2626', paid:'#2563EB' };
        const clr = statusColor[status] || '#6B7280';
        // Update dropdown color immediately
        e.currentTarget.style.background = `${clr}22`;
        e.currentTarget.style.color      = clr;
        e.currentTarget.style.borderColor = `${clr}55`;
        try {
          await API.quotes.update(id, { status });
          // Update local state
          const q = this.state.quotes?.find(q => String(q.id) === String(id));
          if (q) q.status = status;
          this.notify(`Status updated to ${status}`);
        } catch(err) {
          this.notify('Failed to update status', 'error');
        }
      });
    });

    // Edit quote buttons
    if (app.hasPermission('quotes','edit')) document.querySelectorAll('[data-edit-quote]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.editQuote;
        try {
          const quote = await API.quotes.get(id);
          // Store quote being edited in state
          this.state.editingQuote = quote;
          // Go to new quote view (reuses same form)
          this.setView('newquote');
          // After render, populate the form
          setTimeout(() => this.populateEditQuote(quote), 100);
        } catch(err) {
          this.notify('Failed to load quote', 'error');
        }
      });
    });

    // New Quote 
    if (document.getElementById('nq-items-container')) {
      // Single persistent delegated listener on the container for row events
      const nqContainer = document.getElementById('nq-items-container');
      nqContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('nq-remove-row')) {
          e.target.closest('.nq-row')?.remove();
          this.calcNewQuoteTotals();
        }
      });
      nqContainer.addEventListener('input', (e) => {
        if (e.target.classList.contains('nq-qty') || e.target.classList.contains('nq-unit-price')) {
          this.calcNewQuoteTotals();
        }
      });
      nqContainer.addEventListener('change', (e) => {
        if (e.target.classList.contains('nq-section-type')) {
          const input = e.target.closest('.nq-row')?.querySelector('.nq-section-name');
          if (input) input.style.background = e.target.value === 'subsection' ? '#2c2c2c' : '#8B1A1A';
        }
      });

      document.getElementById('nq-vat')?.addEventListener('input', () => this.calcNewQuoteTotals());

      // Catalog search filter 
      document.getElementById('nq-catalog-search')?.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        const sel = document.getElementById('nq-catalog-select');
        if (!sel) return;
        Array.from(sel.options).forEach(opt => {
          if (opt.value === '') return;
          opt.hidden = !!(q && !opt.text.toLowerCase().includes(q));
        });
        const visible = Array.from(sel.options).filter(o => o.value && !o.hidden);
        if (visible.length === 1) sel.value = visible[0].value;
      });

      // Add from catalog 
      let rowIdx = 1;
      document.getElementById('nq-catalog-add-btn')?.addEventListener('click', () => {
        const sel = document.getElementById('nq-catalog-select');
        const qtyInput = document.getElementById('nq-catalog-qty');
        if (!sel || !sel.value) { app.notify('Pick a catalog item first', 'error'); return; }
        const opt = sel.selectedOptions[0];
        const qty = parseFloat(qtyInput?.value || 1);
        const unitPrice = parseFloat(opt.dataset.price || 0);
        const container = document.getElementById('nq-items-container');
        container.insertAdjacentHTML('beforeend', app.renderNewQuoteItemRow(rowIdx++, 'item', {
          name: opt.dataset.name || opt.text,
          qty,
          price: unitPrice,
        }));
        app.calcNewQuoteTotals();
        sel.value = '';
        if (qtyInput) qtyInput.value = 1;
        const searchEl = document.getElementById('nq-catalog-search');
        if (searchEl) { searchEl.value = ''; }
        Array.from(sel.options).forEach(o => o.hidden = false);
      });

      document.getElementById('nq-add-item')?.addEventListener('click', () => {
        document.getElementById('nq-items-container').insertAdjacentHTML('beforeend', this.renderNewQuoteItemRow(rowIdx++));
      });
      document.getElementById('nq-add-section')?.addEventListener('click', () => {
        document.getElementById('nq-items-container').insertAdjacentHTML('beforeend', this.renderNewQuoteItemRow(rowIdx++, 'section'));
      });
      document.getElementById('nq-client')?.addEventListener('change', (e) => {
        const opt = e.target.selectedOptions[0];
        const cp = document.getElementById('nq-contact');
        if (cp && opt) cp.value = opt.dataset.contact || '';
      });
      document.getElementById('nq-preview-btn')?.addEventListener('click', () => {
        this.calcNewQuoteTotals();
        const data = this.collectNewQuoteData();
        const preview = this.buildPreviewQuote(data);
        preview.number = 'PREVIEW';
        preview.created_by = this.state.user?.name || '';
        showQuotePreview(preview, this.state.company);
      });
      document.getElementById('nq-save-btn')?.addEventListener('click', async () => {
        this.calcNewQuoteTotals();
        const data = this.collectNewQuoteData();
        if (!data.client_id) { this.notify('Please select a client', 'error'); return; }
        const editingId = this.state.editingQuote?.id;
        let result;
        if (editingId) {
          result = await API.quotes.update(editingId, data);
          this.state.editingQuote = null;
        } else {
          result = await API.quotes.create(data);
        }
        if (result.id || result.success) {
          this.notify(editingId ? 'Quote updated!' : 'Quote saved!', 'success');
          await this.loadAppData();
          this.state.view = 'quotes';
          this.render();
        } else { this.notify(result.error || 'Failed to save quote', 'error'); }
      });
      this.calcNewQuoteTotals();
    }

    // Catalog 
    const CATEGORIES = ['Tents & Structures','Flowers & Décor','Lighting','Furniture','Catering','Logistics','Audio Visual','Miscellaneous'];
    const UNITS = ['pcs','set','day','hr','table','chair','per person','lot','m²','kg'];

    const calcSell = () => {
      const c = parseFloat(document.getElementById('cat-cost')?.value||0);
      const m = parseFloat(document.getElementById('cat-margin')?.value||0);
      const sp = document.getElementById('cat-sell');
      if (sp) sp.value = (c * (1 + m/100)).toFixed(2);
    };

    const catModalBody = (item={}) => {
      const costVal = item.cost_price||item.amount||'';
      const marginVal = item.margin||'';
      const sellVal = (item.cost_price && item.margin)
        ? (parseFloat(item.cost_price||0)*(1+(parseFloat(item.margin||0)/100))).toFixed(2)
        : (item.unit_price||'');
      return `
      <div class="form-grid">
        <div class="form-group full">
          <label>Item Name</label>
          <input id="cat-name" class="input-field" placeholder="e.g. Floral chandelier" style="margin:0;" value="${item.name||''}">
        </div>
        <div class="form-group">
          <label>Category</label>
          <select id="cat-category" class="input-field" style="margin:0;">
            <option value="">-- Select Category --</option>
            ${CATEGORIES.map(c => '<option value="'+c+'"'+(item.category===c?' selected':'')+'>'+c+'</option>').join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Unit</label>
          <select id="cat-unit" class="input-field" style="margin:0;">
            <option value="">-- Select Unit --</option>
            ${UNITS.map(u => '<option value="'+u+'"'+(item.unit===u?' selected':'')+'>'+u+'</option>').join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Cost / Amount (KES)</label>
          <input id="cat-cost" type="number" min="0" step="0.01" class="input-field"
            placeholder="0.00" style="margin:0;" value="${costVal}" oninput="calcSell()">
        </div>
        <div class="form-group">
          <label>Margin (%)</label>
          <div style="display:flex;align-items:center;gap:6px;">
            <input id="cat-margin" type="number" min="0" max="1000" step="0.1" class="input-field"
              placeholder="e.g. 30" style="margin:0;flex:1;" value="${marginVal}" oninput="calcSell()">
            <span style="font-size:13px;color:#6B7280;white-space:nowrap;">%</span>
          </div>
        </div>
        <div class="form-group">
          <label>Sell Price (auto-calculated)</label>
          <input id="cat-sell" type="number" min="0" step="0.01" class="input-field"
            placeholder="0.00" style="margin:0;background:#F0FDF4;font-weight:700;" readonly value="${sellVal}">
        </div>
        <div class="form-group full">
          <label>Description (optional)</label>
          <textarea id="cat-desc" class="input-field" rows="2" placeholder="Brief description" style="margin:0;">${item.description||''}</textarea>
        </div>
      </div>`;
    };
    window.calcSell = calcSell;

    const saveCatalogItem = async (close, id=null) => {
      const name = document.getElementById('cat-name')?.value?.trim();
      if (!name) { this.notify('Name is required', 'error'); return; }
      const cost = parseFloat(document.getElementById('cat-cost')?.value||0);
      const margin = parseFloat(document.getElementById('cat-margin')?.value||0);
      const payload = {
        name,
        category: document.getElementById('cat-category')?.value,
        unit: document.getElementById('cat-unit')?.value,
        cost_price: cost,
        margin: margin,
        unit_price: cost > 0 ? parseFloat((cost*(1+margin/100)).toFixed(2)) : 0,
        description: document.getElementById('cat-desc')?.value,
      };
      const result = id ? await API.catalog.update(id, payload) : await API.catalog.create(payload);
      if (result.id || result.success) {
        this.notify(id ? 'Item updated!' : 'Item added!');
        close();
        await this.loadAppData();
        this.state.view = 'catalog';
        this.render();
      } else { this.notify(result.error || 'Failed to save', 'error'); }
    };

    if (app.hasPermission('catalog','add')) document.getElementById('cat-add-btn')?.addEventListener('click', () => {
      this.showModal('Add Catalog Item', catModalBody(), (modal, close) => saveCatalogItem(close));
    });

    // Export catalog to Excel/CSV
    document.getElementById('cat-export-btn')?.addEventListener('click', () => {
      this.exportCatalogToExcel();
    });

    // Import catalog from Excel/CSV
    if (app.hasPermission('catalog','add')) document.getElementById('cat-import-btn')?.addEventListener('click', () => {
      document.getElementById('cat-import-file')?.click();
    });

    document.getElementById('cat-import-file')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await this.importCatalogFromFile(file);
      e.target.value = ''; // reset so same file can be re-imported
    });

    if (app.hasPermission('catalog','edit')) document.querySelectorAll('[data-edit-catalog]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.editCatalog;
        const item = (this.state.catalog||[]).find(i => String(i.id) === String(id));
        if (!item) return;
        this.showModal('Edit Catalog Item', catModalBody(item), (modal, close) => saveCatalogItem(close, id));
      });
    });

    if (app.hasPermission('catalog','delete')) document.querySelectorAll('[data-del-catalog]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.delCatalog;
        if (!confirm('Delete this catalog item?')) return;
        await API.catalog.delete(id);
        this.notify('Item deleted');
        await this.loadAppData();
        this.state.view = 'catalog';
        this.render();
      });
    });

    // Clients 
    const cliModalBody = (c={}) => `
      <div class="form-grid">
        <div class="form-group full">
          <label>Client / Company Name <span style="color:var(--red);">*</span></label>
          <input id="cli-name" class="input-field" placeholder="e.g. Joan Langat Events Ltd" style="margin:0;" value="${c.name||''}">
        </div>
        <div class="form-group">
          <label>Client Type <span style="color:var(--red);">*</span></label>
          <select id="cli-type" class="input-field" style="margin:0;">
            <option value="">-- Select Type --</option>
            <option value="individual" ${c.type==='individual'?'selected':''}>Individual</option>
            <option value="corporate" ${c.type==='corporate'?'selected':''}>Corporate / Company</option>
            <option value="ngo" ${c.type==='ngo'?'selected':''}>NGO / Church / Organization</option>
            <option value="government" ${c.type==='government'?'selected':''}>Government</option>
          </select>
        </div>
        <div class="form-group">
          <label>Contact Person <span style="color:var(--red);">*</span></label>
          <input id="cli-contact" class="input-field" placeholder="Full name of contact" style="margin:0;" value="${c.contact_person||''}">
        </div>
        <div class="form-group">
          <label>Phone Number <span style="color:var(--red);">*</span></label>
          <input id="cli-phone" class="input-field" placeholder="e.g. 0700 000 000" style="margin:0;" value="${c.phone||''}">
        </div>
        <div class="form-group">
          <label>WhatsApp Number</label>
          <input id="cli-whatsapp" class="input-field" placeholder="e.g. 0712 345 678" style="margin:0;" value="${c.whatsapp||''}">
        </div>
        <div class="form-group">
          <label>Email Address</label>
          <input id="cli-email" class="input-field" type="email" placeholder="client@email.com" style="margin:0;" value="${c.email||''}">
        </div>
        <div class="form-group">
          <label>Location / Area</label>
          <input id="cli-location" class="input-field" placeholder="e.g. Nairobi, Karen" style="margin:0;" value="${c.location||''}">
        </div>
        <div class="form-group">
          <label>KRA PIN</label>
          <input id="cli-kra" class="input-field" placeholder="e.g. A000000000X" style="margin:0;" value="${c.kra_pin||''}">
        </div>
        <div class="form-group full">
          <label>Full Address</label>
          <input id="cli-address" class="input-field" placeholder="Street / building / estate" style="margin:0;" value="${c.address||''}">
        </div>
        <div class="form-group full">
          <label>Notes / Special Requirements</label>
          <textarea id="cli-notes" class="input-field" placeholder="Any special notes about this client..." style="margin:0;height:70px;resize:vertical;">${c.notes||''}</textarea>
        </div>
      </div>`;

    const saveClient = async (close, id=null) => {
      const name    = document.getElementById('cli-name')?.value?.trim();
      const type    = document.getElementById('cli-type')?.value?.trim();
      const contact = document.getElementById('cli-contact')?.value?.trim();
      const phone   = document.getElementById('cli-phone')?.value?.trim();
      if (!name)    { this.notify('Client name is required', 'error'); return; }
      if (!type)    { this.notify('Please select a client type', 'error'); return; }
      if (!contact) { this.notify('Contact person is required', 'error'); return; }
      if (!phone)   { this.notify('Phone number is required', 'error'); return; }
      const payload = {
        name,
        type,
        email:          document.getElementById('cli-email')?.value?.trim(),
        phone,
        whatsapp:       document.getElementById('cli-whatsapp')?.value?.trim(),
        contact_person: contact,
        location:       document.getElementById('cli-location')?.value?.trim(),
        kra_pin:        document.getElementById('cli-kra')?.value?.trim(),
        address:        document.getElementById('cli-address')?.value?.trim(),
        notes:          document.getElementById('cli-notes')?.value?.trim(),
      };
      const result = id ? await API.clients.update(id, payload) : await API.clients.create(payload);
      if (result.id || result.success) {
        this.notify(id ? 'Client updated!' : 'Client added!');
        close();
        await this.loadAppData();
        this.state.view = 'clients';
        this.render();
      } else { this.notify(result.error || 'Failed to save client', 'error'); }
    };

    if (app.hasPermission('clients','add')) document.getElementById('cli-add-btn')?.addEventListener('click', () => {
      this.showModal('Add Client', cliModalBody(), (modal, close) => saveClient(close));
    });

    if (app.hasPermission('clients','edit')) document.querySelectorAll('[data-edit-client]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.editClient;
        const client = (this.state.clients||[]).find(c => String(c.id) === String(id));
        if (!client) return;
        this.showModal('Edit Client', cliModalBody(client), (modal, close) => saveClient(close, id));
      });
    });

    if (app.hasPermission('clients','delete')) document.querySelectorAll('[data-del-client]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.delClient;
        if (!confirm('Delete this client?')) return;
        await API.clients.delete(id);
        this.notify('Client deleted');
        await this.loadAppData();
        this.state.view = 'clients';
        this.render();
      });
    });

    // Audit Log
    document.getElementById('audit-refresh-btn')?.addEventListener('click', () => {
      this.loadAuditLogs();
    });
    document.getElementById('audit-filter-btn')?.addEventListener('click', () => {
      const filters = {};
      const user   = document.getElementById('audit-filter-user')?.value;
      const module = document.getElementById('audit-filter-module')?.value;
      const action = document.getElementById('audit-filter-action')?.value;
      const from   = document.getElementById('audit-filter-from')?.value;
      const to     = document.getElementById('audit-filter-to')?.value;
      if (user)   filters.user_id = user;
      if (module) filters.module  = module;
      if (action) filters.action  = action;
      if (from)   filters.from    = from;
      if (to)     filters.to      = to;
      this.loadAuditLogs(filters);
    });
    document.getElementById('audit-clear-btn')?.addEventListener('click', () => {
      this.loadAuditLogs();
    });

    // Users (admin only) 

    // User modal body builder
    const usrModalBody = (u={}) => {
      const MODULES = ['catalog','clients','quotes','stats','settings'];
      const perms = u.permissions || {};
      const ck = (m,a) => (perms[m]&&perms[m][a]) ? 'checked' : '';
      return `
        <div class="form-grid">
          <div class="form-group full">
            <label>Full Name <span style="color:var(--red);">*</span></label>
            <input id="usr-name" class="input-field" placeholder="Full name" style="margin:0;" value="${u.name||''}">
          </div>
          <div class="form-group">
            <label>Email Address <span style="color:var(--red);">*</span></label>
            <input id="usr-email" class="input-field" type="email" placeholder="user@email.com" style="margin:0;" value="${u.email||''}">
          </div>
          <div class="form-group">
            <label>Phone Number</label>
            <input id="usr-phone" class="input-field" placeholder="e.g. 0700 000 000" style="margin:0;" value="${u.phone||''}">
          </div>
          <div class="form-group">
            <label>Job Title</label>
            <input id="usr-title" class="input-field" placeholder="e.g. Events Coordinator" style="margin:0;" value="${u.job_title||''}">
          </div>
          <div class="form-group">
            <label>Department</label>
            <select id="usr-dept" class="input-field" style="margin:0;">
              <option value="">-- Select --</option>
              ${['Operations','Sales','Finance','Logistics','Design','Management'].map(d =>
                `<option value="${d}" ${u.department===d?'selected':''}>${d}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Role <span style="color:var(--red);">*</span></label>
            <select id="usr-role" class="input-field" style="margin:0;" onchange="document.getElementById('usr-perms-section').style.display=this.value==='admin'?'none':'block'">
              <option value="user" ${(!u.role||u.role==='user')?'selected':''}>Staff / User</option>
              <option value="admin" ${u.role==='admin'?'selected':''}>Admin (Full Access)</option>
            </select>
          </div>
        </div>
        <div style="margin:14px 0 4px;">
          <div style="font-size:13px;font-weight:700;color:#374151;margin-bottom:8px;">System Access</div>
          <label style="display:inline-flex;align-items:center;gap:6px;margin-right:18px;font-weight:400;">
            <input type="checkbox" name="sys_cayan" ${(!u.systems || u.systems.includes('cayan')) ? 'checked' : ''}> Quotation system
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-weight:400;">
            <input type="checkbox" name="sys_invoices" ${(u.systems && u.systems.includes('invoices')) ? 'checked' : ''}> Invoice system
          </label>
        </div>
        <div style="margin:10px 0;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-weight:400;">
            <input type="checkbox" name="two_factor_enabled" ${u.two_factor_enabled ? 'checked' : ''}> Require an emailed code at sign-in (2-step verification)
          </label>
        </div>
        ${u.id ? `<div style="margin:10px 0;"><button type="button" id="usr-reset-btn" style="padding:8px 14px;background:#fff;color:#760014;border:1px solid #760014;border-radius:7px;font-weight:700;cursor:pointer;font-size:12px;">Reset password &amp; email login</button></div>` : ''}
        ${!u.id ? `<p style="background:#fdf8f0;border:1px solid #e8d5b0;border-radius:8px;padding:10px 14px;font-size:12px;color:#6B7280;margin:12px 0;">
           A secure password will be auto-generated and emailed to the user.
        </p>` : ''}
        <div id="usr-perms-section" style="display:${u.role==='admin'?'none':'block'};">
          <div style="font-size:13px;font-weight:700;color:#374151;margin:16px 0 10px;padding-top:12px;border-top:1px solid #e5e7eb;">
             Module Permissions
          </div>
          <div style="overflow-x:auto;">
            <table style="font-size:12px;width:100%;border-collapse:collapse;">
              <thead>
                <tr>
                  <th style="text-align:left;padding:6px 8px;background:#760014;color:#D0A95E;">Module</th>
                  <th style="padding:6px 8px;background:#760014;color:#D0A95E;text-align:center;">View</th>
                  <th style="padding:6px 8px;background:#760014;color:#D0A95E;text-align:center;">Add</th>
                  <th style="padding:6px 8px;background:#760014;color:#D0A95E;text-align:center;">Edit</th>
                  <th style="padding:6px 8px;background:#760014;color:#D0A95E;text-align:center;">Delete</th>
                </tr>
              </thead>
              <tbody>
                ${MODULES.map((m,i) => {
                  const actions = m==='stats'?['view']:m==='settings'?['view','edit']:['view','add','edit','delete'];
                  return `<tr style="background:${i%2?'#fafafa':'#fff'}">
                    <td style="padding:7px 8px;font-weight:600;text-transform:capitalize;border-bottom:1px solid #eee;">${m}</td>
                    ${['view','add','edit','delete'].map(a => actions.includes(a) ?
                      `<td style="text-align:center;border-bottom:1px solid #eee;padding:7px;">
                        <input type="checkbox" name="perm_${m}_${a}" ${ck(m,a)} style="width:15px;height:15px;cursor:pointer;">
                      </td>` :
                      `<td style="text-align:center;border-bottom:1px solid #eee;padding:7px;color:#D1D5DB;">—</td>`
                    ).join('')}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    };

    const collectPermissions = () => {
      const MODULES = ['catalog','clients','quotes','stats','settings'];
      const perms = {};
      MODULES.forEach(m => {
        const actions = m==='stats'?['view']:m==='settings'?['view','edit']:['view','add','edit','delete'];
        perms[m] = {};
        actions.forEach(a => {
          const cb = document.querySelector(`input[name="perm_${m}_${a}"]`);
          perms[m][a] = cb ? cb.checked : false;
        });
      });
      return perms;
    };

    const saveUser = async (close, id=null) => {
      const name  = document.getElementById('usr-name')?.value?.trim();
      const email = document.getElementById('usr-email')?.value?.trim();
      const role  = document.getElementById('usr-role')?.value;
      if (!name)  { this.notify('Full name is required', 'error'); return; }
      if (!email) { this.notify('Email address is required', 'error'); return; }
      if (!role)  { this.notify('Please select a role', 'error'); return; }
      const systems = ['cayan','invoices'].filter(s => document.querySelector(`input[name="sys_${s}"]`)?.checked);
      if (!systems.length) { this.notify('Select at least one system', 'error'); return; }
      const payload = {
        name, email, role,
        phone:       document.getElementById('usr-phone')?.value?.trim(),
        job_title:   document.getElementById('usr-title')?.value?.trim(),
        department:  document.getElementById('usr-dept')?.value,
        permissions: role === 'admin' ? null : collectPermissions(),
        systems,
        two_factor_enabled: !!document.querySelector('input[name="two_factor_enabled"]')?.checked,
      };
      const result = id ? await API.users.update(id, payload) : await API.users.create(payload);
      if (result.id || result.success) {
        close();
        // Show credentials popup if new user
        if (!id && result.temp_password) {
          setTimeout(() => {
            this.showModal(' User Created — Save Credentials', `
              <div style="background:#fdf8f0;border:2px solid #D0A95E;border-radius:10px;padding:20px;margin-bottom:16px;">
                <p style="font-size:13px;color:#6B7280;margin-bottom:12px;">Share these credentials with the user. This is the only time the password will be shown.</p>
                <table style="width:100%;font-size:14px;border-collapse:collapse;">
                  <tr><td style="padding:8px 0;color:#6B7280;width:120px;">Name</td><td style="padding:8px 0;font-weight:700;">${payload.name}</td></tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Email</td><td style="padding:8px 0;font-weight:700;">${payload.email}</td></tr>
                  <tr style="background:#760014;border-radius:6px;">
                    <td style="padding:10px 8px;color:#D0A95E;font-weight:700;">Password</td>
                    <td style="padding:10px 8px;color:#D0A95E;font-weight:900;font-size:18px;letter-spacing:2px;">${result.temp_password}</td>
                  </tr>
                  <tr><td style="padding:8px 0;color:#6B7280;">Login URL</td><td style="padding:8px 0;"><a href="https://cayan-l.vercel.app" target="_blank">cayan-l.vercel.app</a></td></tr>
                </table>
              </div>
              <button onclick="navigator.clipboard.writeText('Email: ${payload.email}\nPassword: ${result.temp_password}').then(()=>this.textContent='✅ Copied')" 
                style="width:100%;padding:10px;background:#760014;color:#D0A95E;border:none;border-radius:7px;font-weight:700;cursor:pointer;font-size:13px;">
                📋 Copy Credentials
              </button>
            `, (modal, close2) => close2(), 'Close');
          }, 100);
        } else {
          this.notify(id ? 'User updated!' : (result.email_sent ? 'User created! Login details emailed to ' + payload.email : 'User created!'));
        }
        const users = await API.users.getAll();
        this.state.users = users || [];
        this.state.view = 'users';
        this.render();
      } else { this.notify(result.error || 'Failed to save user', 'error'); }
    };

    document.getElementById('usr-add-btn')?.addEventListener('click', () => {
      this.showModal('Add User', usrModalBody(), (modal, close) => saveUser(close));
    });

    // Edit user
    document.querySelectorAll('[data-edit-user]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.editUser;
        const user = (this.state.users||[]).find(u => String(u.id)===String(id));
        if (!user) return;
        this.showModal(`Edit User — ${user.name}`, usrModalBody(user), (modal, close) => saveUser(close, id));
        setTimeout(() => {
          document.getElementById('usr-reset-btn')?.addEventListener('click', async (e) => {
            if (!confirm(`Reset the password for ${user.name}? They will be signed out and emailed a new temporary password.`)) return;
            e.target.disabled = true;
            const r = await API.request(`users/${id}/reset-password`, 'POST');
            e.target.disabled = false;
            if (!r || !r.success) { this.notify((r && r.error) || 'Reset failed', 'error'); return; }
            if (r.email_sent) { this.notify('New password emailed to ' + user.email); }
            else { prompt('The email could not be sent. Give the user this temporary password:', r.temp_password); }
          });
        }, 100);
      });
    });

    // Permissions quick-edit
    document.querySelectorAll('[data-perms-user]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.permsUser;
        const user = (this.state.users||[]).find(u => String(u.id)===String(id));
        if (!user) return;
        if (user.role === 'admin') { this.notify('Admins have full access to everything', 'error'); return; }
        this.showModal(`Permissions — ${user.name}`, usrModalBody(user), async (modal, close) => {
          const perms = collectPermissions();
          const result = await API.users.update(id, { permissions: perms });
          if (result.success) {
            this.notify('Permissions updated!');
            close();
            const users = await API.users.getAll();
            this.state.users = users || [];
            this.state.view = 'users';
            this.render();
          } else { this.notify('Failed to update permissions', 'error'); }
        }, ' Save Permissions');
      });
    });

    // Delete user
    document.querySelectorAll('[data-del-user]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.dataset.delUser;
        const user = (this.state.users||[]).find(u => String(u.id)===String(id));
        if (!confirm(`Delete user "${user?.name}"? This cannot be undone.`)) return;
        const result = await API.users.delete(id);
        if (result.success) {
          this.notify('User deleted');
          this.state.users = (this.state.users||[]).filter(u => String(u.id)!==String(id));
          this.render();
        } else { this.notify(result.error || 'Failed to delete user', 'error'); }
      });
    });

    // Change password for any user (admin)
    document.querySelectorAll('[data-change-pwd]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const uid  = e.currentTarget.dataset.changePwd;
        const name = e.currentTarget.dataset.userName;
        this.showModal(`Change Password — ${name}`, `
          <div class="form-grid">
            <div class="form-group full">
              <label>New Password</label>
              <input type="password" id="new-pwd" class="input-field" placeholder="Min. 6 characters" style="margin:0;">
            </div>
            <div class="form-group full">
              <label>Confirm Password</label>
              <input type="password" id="confirm-pwd" class="input-field" placeholder="Repeat new password" style="margin:0;">
            </div>
          </div>`, async (modal, close) => {
          const np = document.getElementById('new-pwd')?.value;
          const cp = document.getElementById('confirm-pwd')?.value;
          if (!np || np.length < 6) { this.notify('Password must be at least 6 characters', 'error'); return; }
          if (np !== cp) { this.notify('Passwords do not match', 'error'); return; }
          const result = await API.users.update(uid, { password: np });
          if (result.success) { this.notify(`Password updated for ${name}!`); close(); }
          else { this.notify(result.error || 'Failed to update password', 'error'); }
        }, ' Update Password');
      });
    });



    // Change own password (Settings page) 
    document.getElementById('change-pwd-btn')?.addEventListener('click', async () => {
      const current = document.getElementById('pwd-current')?.value;
      const np      = document.getElementById('pwd-new')?.value;
      const cp      = document.getElementById('pwd-confirm')?.value;
      if (!current) { this.notify('Enter your current password', 'error'); return; }
      if (!np || np.length < 6) { this.notify('New password must be at least 6 characters', 'error'); return; }
      if (np !== cp) { this.notify('Passwords do not match', 'error'); return; }
      // Verify current password by attempting login first
      const check = await API.auth.login(this.state.user.email, current);
      if (!check.success) { this.notify('Current password is incorrect', 'error'); return; }
      const result = await API.users.update(this.state.user.id, { password: np });
      if (result.success) {
        this.notify('Password updated successfully!');
        document.getElementById('pwd-current').value = '';
        document.getElementById('pwd-new').value = '';
        document.getElementById('pwd-confirm').value = '';
      } else { this.notify(result.error || 'Failed to update password', 'error'); }
    });

    //  Settings 
    // Signature pad setup 
    const canvas = document.getElementById('sig-pad');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      let drawing = false;
      let lastX = 0, lastY = 0;

      const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        const src = e.touches ? e.touches[0] : e;
        return { x: src.clientX - rect.left, y: src.clientY - rect.top };
      };

      canvas.addEventListener('mousedown',  (e) => { drawing = true; const p = getPos(e); lastX = p.x; lastY = p.y; });
      canvas.addEventListener('touchstart', (e) => { e.preventDefault(); drawing = true; const p = getPos(e); lastX = p.x; lastY = p.y; });
      canvas.addEventListener('mousemove',  (e) => {
        if (!drawing) return;
        const p = getPos(e);
        ctx.beginPath(); ctx.moveTo(lastX, lastY); ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
        lastX = p.x; lastY = p.y;
      });
      canvas.addEventListener('touchmove', (e) => {
        if (!drawing) return; e.preventDefault();
        const p = getPos(e);
        ctx.beginPath(); ctx.moveTo(lastX, lastY); ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
        lastX = p.x; lastY = p.y;
      });
      canvas.addEventListener('mouseup',   () => drawing = false);
      canvas.addEventListener('touchend',  () => drawing = false);
      canvas.addEventListener('mouseleave',() => drawing = false);

      document.getElementById('sig-clear-btn')?.addEventListener('click', () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      });

      document.getElementById('sig-use-btn')?.addEventListener('click', () => {
        // Check canvas is not blank
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const isBlank = !data.some(v => v !== 0);
        if (isBlank) { this.notify('Please draw your signature first', 'error'); return; }
        this.state._pendingSignature = canvas.toDataURL('image/png');
        this.notify('Signature ready — click Save All Settings to apply');
      });
    }

    // Remove signature 
    document.getElementById('sig-remove-btn')?.addEventListener('click', async () => {
      const company = { ...this.state.company, signature: '' };
      const result = await API.company.save(company);
      if (result.success) {
        this.state.company = company;
        this.notify('Signature removed');
        this.render();
      }
    });

    //  Add new T&C point 
    document.getElementById('add-term-btn')?.addEventListener('click', () => {
      const editor = document.getElementById('terms-list-editor');
      const idx = editor.querySelectorAll('.terms-row').length;
      const div = document.createElement('div');
      div.className = 'terms-row';
      div.dataset.idx = idx;
      div.style.cssText = 'display:flex;gap:8px;margin-bottom:8px;align-items:flex-start;';
      div.innerHTML = `
        <span style="font-size:12px;color:#888;padding-top:10px;min-width:18px;">${idx+1}.</span>
        <textarea class="input-field terms-item" rows="2" style="flex:1;margin:0;font-size:12px;resize:vertical;" placeholder="Enter new term..."></textarea>
        <button onclick="this.closest('.terms-row').remove()" style="background:#DC2626;color:#fff;border:none;border-radius:6px;padding:6px 10px;cursor:pointer;font-size:12px;margin-top:4px;flex-shrink:0;">✕</button>`;
      editor.appendChild(div);
      div.querySelector('textarea').focus();
    });

    // Save all settings 
    document.getElementById('set-save-btn')?.addEventListener('click', async () => {
      const logoFile = document.getElementById('set-logo-file')?.files?.[0];
      const sigFile  = document.getElementById('set-sig-file')?.files?.[0];

      // Collect T&C points
      const termItems = [...document.querySelectorAll('.terms-item')]
        .map(t => t.value.trim()).filter(Boolean);

      const readFile = (file) => new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = e => res(e.target.result);
        r.onerror = () => rej();
        r.readAsDataURL(file);
      });

      const saveCompany = async (logoData, sigData) => {
        const company = {
          name:      document.getElementById('set-name')?.value,
          phone:     document.getElementById('set-phone')?.value,
          email:     document.getElementById('set-email')?.value,
          address:   document.getElementById('set-address')?.value,
          currency:  document.getElementById('set-currency')?.value,
          terms:     JSON.stringify(termItems),
          logo:      logoData !== undefined ? logoData : (this.state.company.logo || ''),
          signature: sigData  !== undefined ? sigData  : (this.state.company.signature || ''),
        };
        const result = await API.company.save(company);
        if (result.success) {
          this.state.company = { ...this.state.company, ...company };
          this.state._pendingSignature = null;
          this.notify('Settings saved!');
          this.render();
        } else { this.notify(result.error || 'Failed to save', 'error'); }
      };

      // Resolve logo
      let logoData = undefined;
      if (logoFile) { try { logoData = await readFile(logoFile); } catch(e) {} }

      // Resolve signature — drawn > uploaded > existing
      let sigData = this.state._pendingSignature || undefined;
      if (!sigData && sigFile) { try { sigData = await readFile(sigFile); } catch(e) {} }

      saveCompany(logoData, sigData);
    });
  },

  // kept for compatibility but no longer needed for delegation
  bindNewQuoteRowEvents() {}
});