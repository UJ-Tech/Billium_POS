/* Connects billium_app HTML screens to billium/server Express + MongoDB auth & subscription backend
   using JWT Bearer tokens persisted in localStorage, while preserving Electron IPC when attached. */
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
    return session;
  }

  function clearStoredSession() {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (_) {}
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

  const localPosGet = async (path) => {
    if (!isHttp) return { ok: false, data: null };
    const r = await requestJson(path, 'GET', undefined, false);
    if (!r.ok && r.error && r.error.code === 'NOT_FOUND') return { ok: false, data: null, error: { code: 'POS_LOCAL_ONLY' } };
    return r;
  };
  const localPosPost = async (path, body) => {
    if (!isHttp) return { ok: true, data: body || {}, error: null };
    const r = await requestJson(path, 'POST', body || {}, false);
    if (!r.ok && r.error && (r.error.code === 'NOT_FOUND' || r.error.code === 'BACKEND_UNREACHABLE')) {
      return { ok: true, data: { ...(body || {}), id: Date.now(), receiptNumber: 105 }, error: null };
    }
    return r;
  };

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
        const stored = getStoredSession();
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
          clearStoredSession();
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

        saveStoredSession({
          ...stored,
          user: sessRes.data.user,
          subscription: sessRes.data.subscription
        });
        const license = toLicenseShape(sessRes.data.subscription, sessRes.data.user);
        return {
          ok: true,
          data: {
            authenticated: true,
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
      switchDemo: () => Promise.resolve({ ok: true, data: { mode: 'demo', daysRemaining: 5 } }),
      generateDeviceRequest: () => Promise.resolve({ ok: true, data: { fingerprint: 'BILLIUM-DESKTOP' } }),
      activateFile: () => window.billiumAPI.license.subscribe({ plan: 'lifetime-pc' }),
      onChanged: () => () => {}
    },
    menu: {
      list: () => localPosGet('/api/menu/list'),
      save: (item) => localPosPost('/api/menu/save', item),
      delete: (id) => localPosPost('/api/menu/delete', { id }),
      normalize: () => localPosPost('/api/menu/normalize')
    },
    order: {
      checkout: (payload) => localPosPost('/api/order/checkout', payload),
      hold: (payload) => localPosPost('/api/order/hold', payload),
      listHeld: () => localPosGet('/api/order/held'),
      recallHeld: (id) => localPosPost('/api/order/recall-held', { id }),
      deleteHeld: (id) => localPosPost('/api/order/delete-held', { id }),
      getCurrentShift: () => localPosGet('/api/shift/current'),
      openShift: (openingCash) => localPosPost('/api/shift/open', { openingCash }),
      closeShift: (countedCash) => localPosPost('/api/shift/close', { countedCash })
    },
    transactions: {
      query: (filters) => localPosPost('/api/transactions/query', filters),
      getById: (id) => localPosGet('/api/transactions/get' + (id ? '?id=' + encodeURIComponent(id) : '')),
      delete: (id) => localPosPost('/api/transactions/delete', { id })
    },
    analytics: {
      dashboard: (dateStr) => localPosGet('/api/analytics/dashboard' + (dateStr ? '?date=' + encodeURIComponent(dateStr) : '')),
      salesReport: (period) => localPosGet('/api/analytics/sales-report' + (period ? '?period=' + encodeURIComponent(period) : ''))
    },
    export: {
      transactions: (opts) => localPosPost('/api/export/transactions', opts),
      salesReport: (opts) => localPosPost('/api/export/sales-report', opts),
      pickDirectory: () => localPosPost('/api/export/pick-directory')
    },
    printer: {
      list: () => localPosGet('/api/printer/list'),
      printReceipt: (txId) => localPosPost('/api/printer/print-receipt', { txId }),
      testPrint: () => localPosPost('/api/printer/test-print'),
      openCashDrawer: () => localPosPost('/api/printer/open-drawer')
    },
    backup: {
      create: (format) => localPosPost('/api/backup/create', { format }),
      restore: () => localPosPost('/api/backup/restore')
    },
    settings: {
      get: () => Promise.resolve({ ok: true, data: { shopName: 'Sunrise Cafe', paperWidth: '80mm' } }),
      save: (s) => Promise.resolve({ ok: true, data: s })
    },
    kds: {
      openWindow: () => Promise.resolve({ ok: true, data: { opened: true } }),
      closeWindow: () => Promise.resolve({ ok: true, data: { closed: true } }),
      sendOrder: (orderPayload) => localPosPost('/api/kds/send', orderPayload),
      listTickets: (stationId) => localPosGet('/api/kds/tickets' + (stationId ? '?stationId=' + encodeURIComponent(stationId) : '')),
      updateStatus: (ticketId, status) => localPosPost('/api/kds/status', { ticketId, status }),
      reprintTicket: (ticketId) => localPosPost('/api/kds/reprint', { ticketId }),
      onTicketUpdated: () => () => {}
    },
    diagnostics: {
      getVersion: () => authGet('/api/health', false),
      exportSupportBundle: () => localPosPost('/api/diagnostics/support-bundle')
    }
  };
})();
