/* Connects billium_app HTML screens to billium/server Express + MongoDB auth,
   Razorpay subscription, and single-device session backend using JWT Bearer tokens
   persisted in localStorage + Electron userData, plus per-user isolated workspace storage. */
(function () {
  'use strict';

  if (window.billiumAPI) return;

  const AUTH_STORAGE_KEY = 'billium.auth.session.v1';
  const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  function resolveAuthBase() {
    try {
      const custom = localStorage.getItem('billium_auth_url');
      if (custom) return custom.replace(/\/+$/, '');
    } catch (_) {}
    if (isHttp && (window.location.pathname.startsWith('/app') || window.location.port === '4310')) {
      return '';
    }
    return 'http://127.0.0.1:4310';
  }

  function getStoredSession() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.expiresAt && Date.now() >= Date.parse(parsed.expiresAt)) {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function saveStoredSession(payload) {
    if (!payload || !payload.token) return null;
    const session = {
      token: payload.token,
      tokenType: payload.tokenType || 'Bearer',
      issuedAt: payload.issuedAt || null,
      expiresAt: payload.expiresAt || null,
      createdAt: payload.createdAt || (payload.user && payload.user.createdAt) || null,
      user: payload.user || null,
      subscription: payload.subscription || null
    };
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } catch (_) {}
    if (window.billiumDesktop && typeof window.billiumDesktop.saveSession === 'function') {
      try { window.billiumDesktop.saveSession(session); } catch (_) {}
    }
    return session;
  }

  function clearStoredSession() {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (_) {}
    if (window.billiumDesktop && typeof window.billiumDesktop.clearSession === 'function') {
      try { window.billiumDesktop.clearSession(); } catch (_) {}
    }
  }

  function toLicenseShape(sub, user) {
    const s = sub || {};
    const status = s.status || (user && user.subscriptionStatus) || 'trial';
    const expired = Boolean(s.expired) || status === 'expired';
    let mode = 'trial';
    if (expired) mode = 'expired';
    else if (status === 'active') mode = 'licensed';

    return {
      mode,
      plan: s.plan || (user && user.subscriptionPlan) || 'trial-5-day',
      planLabel: s.planLabel || (mode === 'licensed' ? 'Pro' : '5-Day Free Trial'),
      daysRemaining: s.daysRemaining !== undefined ? s.daysRemaining : (expired ? 0 : 5),
      trialStartAt: user && user.trialStartAt ? Date.parse(user.trialStartAt) : null,
      trialExpiresAt: (s.expiresAt && mode === 'trial')
        ? Date.parse(s.expiresAt)
        : (user && user.trialExpiresAt ? Date.parse(user.trialExpiresAt) : null),
      subscribedAt: user && user.subscribedAt ? Date.parse(user.subscribedAt) : null,
      subscriptionExpiresAt: (s.expiresAt && mode === 'licensed')
        ? Date.parse(s.expiresAt)
        : (user && user.subscriptionExpiresAt ? Date.parse(user.subscriptionExpiresAt) : null),
      expired,
      licenseeName: (user && user.name) || 'Billium Operator'
    };
  }

  async function parseJsonResponse(res) {
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'BACKEND_UNREACHABLE',
          message: 'Auth server is not reachable. Start it with: cd billium && npm run auth'
        }
      };
    }
    return res.json();
  }

  async function requestJson(url, method, body, useBearer) {
    const headers = { 'Content-Type': 'application/json' };
    if (useBearer) {
      const sess = getStoredSession();
      if (sess && sess.token) {
        headers.Authorization = 'Bearer ' + sess.token;
      }
    }
    try {
      const res = await fetch(url, {
        method,
        headers,
        cache: 'no-store',
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const json = await parseJsonResponse(res);
      if (res.status === 401 && useBearer) {
        clearStoredSession();
      }
      return json;
    } catch (_) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'NETWORK_ERROR',
          message: 'Cannot connect to Billium auth server (http://127.0.0.1:4310). Start it with: cd billium && npm run auth'
        }
      };
    }
  }

  const authGet = (path, useBearer) => requestJson(resolveAuthBase() + path, 'GET', undefined, useBearer);
  const authPost = (path, body, useBearer) => requestJson(resolveAuthBase() + path, 'POST', body || {}, useBearer);

  function getWorkspaceKey() {
    const sess = getStoredSession();
    const uid = sess && sess.user && (sess.user.id || sess.user._id || sess.user.email);
    if (uid) return 'billium.workspace.v1.' + String(uid).toLowerCase();
    return 'billium.workspace.v1.local';
  }

  function formatIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function formatDisplayDate(date) {
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return d + '/' + m + '/' + date.getFullYear();
  }

  function formatDisplayTime(date) {
    return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  }

  function createEmptyWorkspace() {
    return {
      menu: [],
      heldOrders: [],
      transactions: [],
      kdsTickets: [],
      nextReceiptNumber: 1,
      nextOrderId: 1,
      nextTicketId: 1,
      shift: {
        shiftNumber: 1,
        open: true,
        openingCash: 0,
        openedAt: new Date().toISOString()
      },
      settings: {
        shopName: '',
        shopContact: '',
        gstNumber: '',
        shopAddress: '',
        storageDir: 'D:\\BilliumExports',
        printerName: 'EPSON TM-T82III Receipt',
        paperWidth: '80mm',
        silentPrint: 'Enabled after setup'
      }
    };
  }

  function readWorkspace() {
    const fallback = createEmptyWorkspace();
    try {
      const raw = localStorage.getItem(getWorkspaceKey());
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        ...fallback,
        ...parsed,
        shift: { ...fallback.shift, ...(parsed.shift || {}) },
        settings: { ...fallback.settings, ...(parsed.settings || {}) },
        menu: Array.isArray(parsed.menu) ? parsed.menu : [],
        heldOrders: Array.isArray(parsed.heldOrders) ? parsed.heldOrders : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        kdsTickets: Array.isArray(parsed.kdsTickets) ? parsed.kdsTickets : []
      };
    } catch (_) {
      return fallback;
    }
  }

  function writeWorkspace(ws) {
    try {
      localStorage.setItem(getWorkspaceKey(), JSON.stringify(ws));
    } catch (_) {}
    return ws;
  }

  function hasActiveSession() {
    const sess = getStoredSession();
    if (sess && sess.token) return true;
    try {
      return sessionStorage.getItem('billium_local_authed') === '1';
    } catch (_) {
      return false;
    }
  }

  function computeOrderTotals(payload) {
    const items = Array.isArray(payload && payload.items) ? payload.items : [];
    const subtotal = items.reduce((sum, it) => sum + Number(it.unitPrice || 0) * Number(it.quantity || 1), 0);
    const discountPercent = Math.min(100, Math.max(0, Number(payload && payload.discountPercent) || 0));
    const discountAmount = subtotal * (discountPercent / 100);
    const total = Math.max(0, subtotal - discountAmount);
    return { items, subtotal, discountPercent, discountAmount, total };
  }

  function aggregateTopSellers(txList) {
    const map = new Map();
    txList.forEach((tx) => {
      (tx.items || []).forEach((it) => {
        const variantName = it.variantName || 'Regular';
        const key = (it.name || 'Item') + '::' + variantName;
        const entry = map.get(key) || {
          name: it.name || 'Item',
          variantName,
          label: (it.name || 'Item') + (variantName ? ' (' + variantName + ')' : ''),
          qty: 0,
          revenue: 0
        };
        const qty = Number(it.quantity || 0);
        entry.qty += qty;
        entry.revenue += Number(it.unitPrice || 0) * qty;
        map.set(key, entry);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }

  function stationLabelFor(stationId) {
    const s = String(stationId || 'kitchen').toLowerCase();
    if (s.includes('bev')) return 'Beverages';
    if (s.includes('grill')) return 'Grill & Sandwiches';
    return 'Main Kitchen';
  }

  window.billiumAPI = {
    __bridgeMode: 'http-jwt',
    auth: {
      login: async (creds) => {
        const res = await authPost('/api/auth/login', creds, false);
        if (!res || !res.ok || !res.data) return res;
        saveStoredSession(res.data);
        const license = toLicenseShape(res.data.subscription, res.data.user);
        return {
          ok: true,
          data: {
            token: res.data.token,
            user: res.data.user,
            subscription: res.data.subscription,
            license,
            expired: license.expired
          },
          error: null
        };
      },
      signup: async (creds) => {
        const res = await authPost('/api/auth/signup', creds, false);
        if (!res || !res.ok || !res.data) return res;
        saveStoredSession(res.data);
        writeWorkspace(createEmptyWorkspace());
        const license = toLicenseShape(res.data.subscription, res.data.user);
        return {
          ok: true,
          data: {
            token: res.data.token,
            user: res.data.user,
            subscription: res.data.subscription,
            license,
            expired: license.expired
          },
          error: null
        };
      },
      session: async () => {
        const health = await authGet('/api/health', false);
        if (!health || !health.ok) {
          return {
            ok: false,
            data: null,
            error: (health && health.error) || {
              code: 'BACKEND_UNREACHABLE',
              message: 'Cannot reach auth server. Start it with: cd billium && npm run auth'
            }
          };
        }
        const storage = (health.data && health.data.storage) || 'json-fallback';
        let stored = getStoredSession();
        if ((!stored || !stored.token) && window.billiumDesktop && typeof window.billiumDesktop.getSession === 'function') {
          try {
            const diskSess = await window.billiumDesktop.getSession();
            if (diskSess && diskSess.token) {
              stored = saveStoredSession(diskSess);
            }
          } catch (_) {}
        }
        if (!stored || !stored.token) {
          return {
            ok: true,
            data: {
              authenticated: false,
              user: null,
              license: null,
              storage
            },
            error: null
          };
        }

        const sessRes = await authGet('/api/auth/session', true);
        if (!sessRes || !sessRes.ok || !sessRes.data) {
          const code = sessRes && sessRes.error ? sessRes.error.code : '';
          const msg = sessRes && sessRes.error ? sessRes.error.message : null;
          if (['SESSION_SUPERSEDED', 'TOKEN_EXPIRED', 'TOKEN_REVOKED', 'INVALID_TOKEN', 'UNAUTHENTICATED'].includes(code)) {
            clearStoredSession();
          }
          return {
            ok: true,
            data: {
              authenticated: false,
              user: null,
              license: null,
              reason: code || null,
              message: msg,
              storage
            },
            error: null
          };
        }

        saveStoredSession({
          ...stored,
          token: sessRes.data.token || stored.token,
          tokenType: sessRes.data.tokenType || stored.tokenType || 'Bearer',
          issuedAt: sessRes.data.issuedAt || stored.issuedAt || null,
          expiresAt: sessRes.data.expiresAt || stored.expiresAt || null,
          user: sessRes.data.user,
          subscription: sessRes.data.subscription
        });
        const license = toLicenseShape(sessRes.data.subscription, sessRes.data.user);
        return {
          ok: true,
          data: {
            authenticated: true,
            token: sessRes.data.token || stored.token,
            issuedAt: sessRes.data.issuedAt || stored.issuedAt || null,
            expiresAt: sessRes.data.expiresAt || stored.expiresAt || null,
            user: sessRes.data.user,
            subscription: sessRes.data.subscription,
            license,
            storage
          },
          error: null
        };
      },
      logout: async () => {
        const res = await authPost('/api/auth/logout', {}, true);
        clearStoredSession();
        return res && res.ok ? res : { ok: true, data: { loggedOut: true }, error: null };
      },
      checkSession: async () => {
        const stored = getStoredSession();
        if (!stored || !stored.token) {
          return { ok: true, data: { authenticated: false, reason: 'UNAUTHENTICATED' }, error: null };
        }
        const res = await authGet('/api/auth/session-check', true);
        if (!res || !res.ok || !res.data) {
          const code = res && res.error ? res.error.code : '';
          const message = res && res.error ? res.error.message : null;
          if (['SESSION_SUPERSEDED', 'TOKEN_EXPIRED', 'TOKEN_REVOKED', 'INVALID_TOKEN', 'UNAUTHENTICATED'].includes(code)) {
            clearStoredSession();
            return { ok: true, data: { authenticated: false, reason: code, message }, error: null };
          }
          return res;
        }
        return { ok: true, data: { authenticated: true, sid: res.data.sid || null }, error: null };
      },
      getSessionStreamUrl: () => {
        const stored = getStoredSession();
        if (!stored || !stored.token) return null;
        return resolveAuthBase() + '/api/auth/session-stream?token=' + encodeURIComponent(stored.token);
      },
      forgotPassword: (payload) => authPost('/api/auth/forgot-password', payload, false),
      resetPassword: (payload) => authPost('/api/auth/reset-password', payload, false),
      validateEmail: (payload) => authPost('/api/auth/validate-email', payload, false)
    },
    license: {
      getStatus: async () => {
        const stored = getStoredSession();
        if (!stored || !stored.token) {
          return {
            ok: true,
            data: {
              mode: 'demo',
              plan: 'trial-5-day',
              planLabel: '5-Day Free Trial',
              daysRemaining: 5,
              expired: false
            },
            error: null
          };
        }
        const res = await authGet('/api/subscription/status', true);
        if (!res || !res.ok || !res.data) {
          return {
            ok: true,
            data: toLicenseShape(stored.subscription, stored.user),
            error: null
          };
        }
        return {
          ok: true,
          data: toLicenseShape(res.data.subscription, stored.user),
          error: null
        };
      },
      subscribe: async (opts) => {
        const res = await authPost('/api/subscription/subscribe', opts, true);
        if (!res || !res.ok || !res.data) return res;
        const stored = getStoredSession();
        if (stored) {
          saveStoredSession({
            ...stored,
            user: res.data.user || stored.user,
            subscription: res.data.subscription
          });
        }
        const license = toLicenseShape(res.data.subscription, res.data.user);
        return {
          ok: true,
          data: {
            user: res.data.user,
            subscription: res.data.subscription,
            license,
            record: res.data.record
          },
          error: null
        };
      },
      getPaymentConfig: () => authGet('/api/subscription/razorpay/config', false),
      createRazorpayOrder: (opts) => authPost('/api/subscription/razorpay/create-order', opts, true),
      verifyRazorpayPayment: async (payload) => {
        const res = await authPost('/api/subscription/razorpay/verify', payload, true);
        if (!res || !res.ok || !res.data) return res;
        const stored = getStoredSession();
        if (stored) {
          saveStoredSession({
            ...stored,
            user: res.data.user || stored.user,
            subscription: res.data.subscription
          });
        }
        const license = toLicenseShape(res.data.subscription, res.data.user);
        return {
          ok: true,
          data: {
            user: res.data.user,
            subscription: res.data.subscription,
            license,
            record: res.data.record,
            payment: res.data.payment
          },
          error: null
        };
      },
      switchDemo: () => Promise.resolve({ ok: true, data: { mode: 'demo', daysRemaining: 5 } }),
      generateDeviceRequest: () => Promise.resolve({ ok: true, data: { fingerprint: 'BILLIUM-DESKTOP' } }),
      activateFile: () => window.billiumAPI.license.subscribe({ plan: 'pro-quarterly' }),
      onChanged: () => () => {}
    },
    menu: {
      list: async () => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        return { ok: true, data: ws.menu.slice(), error: null };
      },
      save: async (item) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const payload = item || {};
        const displayOrder = parseInt(payload.displayOrder, 10) || 1;
        const editingId = payload.id != null ? Number(payload.id) : null;
        const dup = ws.menu.find((m) => Number(m.displayOrder) === displayOrder && Number(m.id) !== editingId);
        if (dup) {
          return {
            ok: false,
            data: null,
            error: { code: 'DUPLICATE_ORDER', message: 'Item index #' + displayOrder + ' is already used by ' + dup.name }
          };
        }
        const saved = {
          id: editingId || Date.now(),
          displayOrder,
          name: String(payload.name || '').trim() || 'Item',
          category: String(payload.category || '').trim() || 'General',
          kdsStationId: payload.kdsStationId || 'kitchen',
          variants: Array.isArray(payload.variants) && payload.variants.length
            ? payload.variants
            : [{ name: 'Regular', price: 0 }]
        };
        const idx = editingId != null ? ws.menu.findIndex((m) => Number(m.id) === editingId) : -1;
        if (idx !== -1) ws.menu[idx] = saved;
        else ws.menu.push(saved);
        writeWorkspace(ws);
        return { ok: true, data: saved, error: null };
      },
      delete: async (id) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.menu = ws.menu.filter((m) => Number(m.id) !== Number(id));
        writeWorkspace(ws);
        return { ok: true, data: { id: Number(id) }, error: null };
      },
      normalize: async () => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.menu.sort((a, b) => Number(a.displayOrder) - Number(b.displayOrder));
        writeWorkspace(ws);
        return { ok: true, data: ws.menu.slice(), error: null };
      }
    },
    order: {
      checkout: async (payload) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const totals = computeOrderTotals(payload);
        const now = new Date();
        const tx = {
          id: ws.nextOrderId++,
          receiptNumber: ws.nextReceiptNumber++,
          dateIso: formatIsoDate(now),
          date: formatDisplayDate(now),
          time: formatDisplayTime(now),
          customerName: (payload && payload.customerName) || 'Counter',
          paymentType: (payload && payload.paymentType) || 'Cash',
          discountPercent: totals.discountPercent,
          discountAmount: totals.discountAmount,
          subtotal: totals.subtotal,
          total: totals.total,
          items: totals.items
        };
        ws.transactions.unshift(tx);
        writeWorkspace(ws);
        return { ok: true, data: tx, error: null };
      },
      hold: async (payload) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const totals = computeOrderTotals(payload);
        const now = new Date();
        const held = {
          id: ws.nextOrderId++,
          label: (payload && payload.customerName) || 'Parked Order',
          heldAt: formatDisplayTime(now),
          customerName: (payload && payload.customerName) || 'Walk-in',
          paymentType: (payload && payload.paymentType) || 'Cash',
          discountPercent: totals.discountPercent,
          subtotal: totals.subtotal,
          total: totals.total,
          items: totals.items
        };
        ws.heldOrders.unshift(held);
        writeWorkspace(ws);
        return { ok: true, data: held, error: null };
      },
      listHeld: async () => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        return { ok: true, data: ws.heldOrders.slice(), error: null };
      },
      recallHeld: async (id) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const idx = ws.heldOrders.findIndex((o) => Number(o.id) === Number(id));
        if (idx === -1) return { ok: false, data: null, error: { code: 'NOT_FOUND', message: 'Held order not found' } };
        const [recalled] = ws.heldOrders.splice(idx, 1);
        writeWorkspace(ws);
        return { ok: true, data: recalled, error: null };
      },
      deleteHeld: async (id) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.heldOrders = ws.heldOrders.filter((o) => Number(o.id) !== Number(id));
        writeWorkspace(ws);
        return { ok: true, data: { id: Number(id) }, error: null };
      },
      getCurrentShift: async () => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        return { ok: true, data: ws.shift, error: null };
      },
      openShift: async (openingCash) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.shift = {
          shiftNumber: (ws.shift && ws.shift.shiftNumber ? ws.shift.shiftNumber : 0) + 1,
          open: true,
          openingCash: Number(openingCash) || 0,
          openedAt: new Date().toISOString()
        };
        writeWorkspace(ws);
        return { ok: true, data: ws.shift, error: null };
      },
      closeShift: async (countedCash) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.shift = { ...ws.shift, open: false, countedCash: Number(countedCash) || 0, closedAt: new Date().toISOString() };
        writeWorkspace(ws);
        return { ok: true, data: ws.shift, error: null };
      }
    },
    transactions: {
      query: async (filters) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const f = filters || {};
        const q = String(f.search || '').trim().toLowerCase();
        const pay = String(f.paymentType || 'All').toLowerCase();
        const dateFilter = String(f.date || '').trim();
        const items = ws.transactions.filter((tx) => {
          if (dateFilter && tx.dateIso !== dateFilter) return false;
          if (!pay.includes('all') && String(tx.paymentType || '').toLowerCase() !== pay) return false;
          if (q) {
            const hay = ('#' + tx.receiptNumber + ' ' + (tx.customerName || '') + ' ' + (tx.paymentType || '')).toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return { ok: true, data: { items, total: items.length }, error: null };
      },
      getById: async (id) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        if (!id) return { ok: true, data: ws.transactions[0] || null, error: null };
        const found = ws.transactions.find((t) => Number(t.id) === Number(id) || Number(t.receiptNumber) === Number(id)) || null;
        return { ok: true, data: found, error: null };
      },
      delete: async (id) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.transactions = ws.transactions.filter((t) => Number(t.id) !== Number(id));
        writeWorkspace(ws);
        return { ok: true, data: { id: Number(id) }, error: null };
      }
    },
    analytics: {
      dashboard: async (dateStr) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const now = new Date();
        const todayIso = formatIsoDate(now);
        const yest = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const yestIso = formatIsoDate(yest);
        const lookupIso = dateStr || todayIso;

        const todayTxs = ws.transactions.filter((t) => t.dateIso === todayIso);
        const yesterdayTxs = ws.transactions.filter((t) => t.dateIso === yestIso);
        const lookupTxs = ws.transactions.filter((t) => t.dateIso === lookupIso);

        const sumRev = (list) => list.reduce((s, t) => s + Number(t.total || 0), 0);
        const todayRevenue = sumRev(todayTxs);
        const todayBills = todayTxs.length;
        const onlineRevenue = sumRev(todayTxs.filter((t) => String(t.paymentType || '').toLowerCase().includes('online')));
        const cashRevenue = sumRev(todayTxs.filter((t) => !String(t.paymentType || '').toLowerCase().includes('online')));
        const activeKdsCount = ws.kdsTickets.filter((t) => t.status !== 'served').length;

        return {
          ok: true,
          data: {
            todayRevenue,
            todayBills,
            avgBill: todayBills > 0 ? todayRevenue / todayBills : 0,
            onlineRevenue,
            cashRevenue,
            activeKdsCount,
            heldCount: ws.heldOrders.length,
            topSellers: aggregateTopSellers(todayTxs).slice(0, 5),
            yesterdayRevenue: sumRev(yesterdayTxs),
            yesterdayBills: yesterdayTxs.length,
            lookupDate: lookupIso,
            lookupRevenue: sumRev(lookupTxs),
            lookupBills: lookupTxs.length,
            nextReceiptNumber: ws.nextReceiptNumber
          },
          error: null
        };
      },
      salesReport: async (period) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const p = typeof period === 'object' && period ? period : { period: period || '' };
        const list = ws.transactions.filter((tx) => {
          if (p.date) return tx.dateIso === p.date;
          if (p.month && /^\d{4}-\d{2}$/.test(p.month)) return String(tx.dateIso || '').startsWith(p.month);
          return true;
        });
        const totalRevenue = list.reduce((s, t) => s + Number(t.total || 0), 0);
        const totalItemsSold = list.reduce(
          (s, t) => s + (t.items || []).reduce((n, it) => n + Number(it.quantity || 0), 0),
          0
        );
        return {
          ok: true,
          data: {
            totalRevenue,
            totalItemsSold,
            items: aggregateTopSellers(list),
            exportDir: (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports'
          },
          error: null
        };
      }
    },
    export: {
      transactions: async (opts) => {
        const ws = readWorkspace();
        const dir = (opts && opts.dir) || (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports';
        const ext = opts && opts.format === 'excel' ? 'xlsx' : 'pdf';
        return { ok: true, data: { filePath: dir + '\\billium-transactions.' + ext }, error: null };
      },
      salesReport: async (opts) => {
        const ws = readWorkspace();
        const dir = (opts && opts.dir) || (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports';
        const ext = opts && opts.format === 'csv' ? 'csv' : 'pdf';
        return { ok: true, data: { filePath: dir + '\\billium-sales-report.' + ext }, error: null };
      },
      pickDirectory: async () => {
        const ws = readWorkspace();
        return { ok: true, data: (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports', error: null };
      }
    },
    printer: {
      list: async () => ({ ok: true, data: ['EPSON TM-T82III Receipt', 'Microsoft Print to PDF'], error: null }),
      printReceipt: async (txId) => ({ ok: true, data: { printed: true, txId }, error: null }),
      testPrint: async () => ({ ok: true, data: { printed: true }, error: null }),
      openCashDrawer: async () => ({ ok: true, data: { opened: true }, error: null })
    },
    backup: {
      create: async (format) => {
        const ws = readWorkspace();
        const dir = (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports';
        return { ok: true, data: { filePath: dir + '\\billium-backup-' + Date.now() + '.' + (format || 'json') }, error: null };
      },
      restore: async () => ({ ok: true, data: { restored: true }, error: null })
    },
    settings: {
      get: async () => {
        if (!hasActiveSession()) return { ok: true, data: null, error: null };
        const ws = readWorkspace();
        return { ok: true, data: { ...ws.settings }, error: null };
      },
      save: async (s) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        ws.settings = { ...ws.settings, ...(s || {}) };
        writeWorkspace(ws);
        return { ok: true, data: { ...ws.settings }, error: null };
      }
    },
    kds: {
      openWindow: () => Promise.resolve({ ok: true, data: { opened: true } }),
      closeWindow: () => Promise.resolve({ ok: true, data: { closed: true } }),
      sendOrder: async (orderPayload) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const p = orderPayload || {};
        const ticket = {
          id: ws.nextTicketId++,
          receiptNumber: !p.receiptNumber || p.receiptNumber === 'NEW' ? String(ws.nextReceiptNumber) : String(p.receiptNumber),
          customerName: p.customerName || 'Counter',
          stationId: p.stationId || 'kitchen',
          stationLabel: stationLabelFor(p.stationId),
          status: 'new',
          elapsed: '00:01',
          createdAt: Date.now(),
          items: Array.isArray(p.items) ? p.items : []
        };
        ws.kdsTickets.unshift(ticket);
        writeWorkspace(ws);
        return { ok: true, data: ticket, error: null };
      },
      listTickets: async (stationId) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const st = String(stationId || 'all').toLowerCase();
        const list = st === 'all' ? ws.kdsTickets.slice() : ws.kdsTickets.filter((t) => String(t.stationId || '').toLowerCase() === st);
        return { ok: true, data: list, error: null };
      },
      updateStatus: async (ticketId, status) => {
        if (!hasActiveSession()) return { ok: false, data: null, error: { code: 'AUTH_REQUIRED' } };
        const ws = readWorkspace();
        const ticket = ws.kdsTickets.find((t) => Number(t.id) === Number(ticketId));
        if (!ticket) return { ok: false, data: null, error: { code: 'NOT_FOUND', message: 'Ticket not found' } };
        ticket.status = status;
        writeWorkspace(ws);
        return { ok: true, data: ticket, error: null };
      },
      reprintTicket: async (ticketId) => ({ ok: true, data: { reprinted: true, ticketId }, error: null }),
      onTicketUpdated: () => () => {}
    },
    diagnostics: {
      getVersion: () => authGet('/api/health', false),
      exportSupportBundle: async () => {
        const ws = readWorkspace();
        const dir = (ws.settings && ws.settings.storageDir) || 'D:\\BilliumExports';
        return { ok: true, data: { filePath: dir + '\\billium-support-bundle.zip' }, error: null };
      }
    }
  };
})();
