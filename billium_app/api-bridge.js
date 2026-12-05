/* Connects billium_app HTML screens to the Billium Express + SQLite server
   (/api/*) when running in a browser, or uses Electron preload's
   window.billiumAPI directly when running inside the Electron shell. */
(function () {
  'use strict';

  if (window.billiumAPI) return;

  var TOKEN_KEY = 'billium.auth.session.v1';
  var isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  function readSession() {
    try {
      var raw = localStorage.getItem(TOKEN_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function getToken() {
    var session = readSession();
    return session && session.token ? session.token : null;
  }

  function saveSession(data) {
    if (!data || !data.token) return;
    try {
      localStorage.setItem(
        TOKEN_KEY,
        JSON.stringify({
          token: data.token,
          tokenType: data.tokenType || 'Bearer',
          issuedAt: data.issuedAt || null,
          expiresAt: data.expiresAt || null,
          createdAt: data.createdAt || (data.user && data.user.createdAt) || null,
          user: data.user || null
        })
      );
    } catch (_) {
      /* storage unavailable: requests still work for this page load */
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (_) {
      /* ignore */
    }
  }

  function authHeaders(extra) {
    var headers = Object.assign({}, extra || {});
    var token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    return headers;
  }

  async function parseJsonResponse(res) {
    if (res.status === 401) clearSession();
    var contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'BACKEND_UNREACHABLE',
          message: 'Billium backend server is not running on this port. Start it with: cd billium && npm run web'
        }
      };
    }
    return res.json();
  }

  async function apiGet(path) {
    if (!isHttp) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'OFFLINE_FILE',
          message: 'Opened as local file without backend. Start the server with: cd billium && npm run web'
        }
      };
    }
    try {
      var res = await fetch(path, { cache: 'no-store', headers: authHeaders() });
      return await parseJsonResponse(res);
    } catch (_) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'NETWORK_ERROR',
          message: 'Cannot connect to Billium backend server. Start it with: cd billium && npm run web'
        }
      };
    }
  }

  async function apiPost(path, body) {
    if (!isHttp) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'OFFLINE_FILE',
          message: 'Opened as local file without backend. Start the server with: cd billium && npm run web'
        }
      };
    }
    try {
      var res = await fetch(path, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body || {})
      });
      return await parseJsonResponse(res);
    } catch (_) {
      return {
        ok: false,
        data: null,
        error: {
          code: 'NETWORK_ERROR',
          message: 'Cannot connect to Billium backend server. Start it with: cd billium && npm run web'
        }
      };
    }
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
    __bridgeMode: isHttp ? 'http' : 'offline-file',
    menu: {
      list: () => apiGet('/api/menu/list'),
      save: (item) => apiPost('/api/menu/save', item),
      delete: (id) => apiPost('/api/menu/delete', { id }),
      normalize: () => apiPost('/api/menu/normalize')
    },
    order: {
      checkout: (payload) => apiPost('/api/order/checkout', payload),
      hold: (payload) => apiPost('/api/order/hold', payload),
      listHeld: () => apiGet('/api/order/held'),
      recallHeld: (id) => apiPost('/api/order/recall-held', { id }),
      deleteHeld: (id) => apiPost('/api/order/delete-held', { id }),
      getCurrentShift: () => apiGet('/api/shift/current'),
      openShift: (openingCash) => apiPost('/api/shift/open', { openingCash }),
      closeShift: (countedCash) => apiPost('/api/shift/close', { countedCash })
    },
    transactions: {
      query: (filters) => apiPost('/api/transactions/query', filters),
      getById: (id) => apiGet('/api/transactions/get' + (id ? '?id=' + encodeURIComponent(id) : '')),
      delete: (id) => apiPost('/api/transactions/delete', { id })
    },
    analytics: {
      dashboard: (dateStr) => apiGet('/api/analytics/dashboard' + (dateStr ? '?date=' + encodeURIComponent(dateStr) : '')),
      salesReport: (period) => apiGet('/api/analytics/sales-report' + (period ? '?period=' + encodeURIComponent(period) : ''))
    },
    export: {
      transactions: (opts) => apiPost('/api/export/transactions', opts),
      salesReport: (opts) => apiPost('/api/export/sales-report', opts),
      pickDirectory: () => apiPost('/api/export/pick-directory')
    },
    printer: {
      list: () => apiGet('/api/printer/list'),
      printReceipt: (txId) => apiPost('/api/printer/print-receipt', { txId }),
      testPrint: () => apiPost('/api/printer/test-print'),
      openCashDrawer: () => apiPost('/api/printer/open-drawer')
    },
    backup: {
      create: (format) => apiPost('/api/backup/create', { format }),
      restore: () => apiPost('/api/backup/restore')
    },
    license: {
      getStatus: () => apiGet('/api/license/status'),
      switchDemo: () => apiPost('/api/license/demo'),
      generateDeviceRequest: () => apiPost('/api/license/device-request'),
      activateFile: () => apiPost('/api/license/activate'),
      subscribe: (opts) => apiPost('/api/license/subscribe', opts),
      onChanged: () => () => {}
    },
    settings: {
      get: () => apiGet('/api/settings/get'),
      save: (settings) => apiPost('/api/settings/save', settings)
    },
    auth: {
      login: async (creds) => {
        var res = await apiPost('/api/auth/login', creds);
        if (res && res.ok && res.data) saveSession(res.data);
        return res;
      },
      signup: async (creds) => {
        var res = await apiPost('/api/auth/signup', creds);
        if (res && res.ok && res.data) saveSession(res.data);
        return res;
      },
      session: async () => {
        var res = await apiGet('/api/auth/session');
        if (!res || !res.ok) clearSession();
        return res;
      },
      logout: async () => {
        var res = await apiPost('/api/auth/logout');
        clearSession();
        return res;
      }
    },
    kds: {
      openWindow: () => Promise.resolve({ ok: true, data: { opened: true } }),
      closeWindow: () => Promise.resolve({ ok: true, data: { closed: true } }),
      sendOrder: (orderPayload) => apiPost('/api/kds/send', orderPayload),
      listTickets: (stationId) => apiGet('/api/kds/tickets' + (stationId ? '?stationId=' + encodeURIComponent(stationId) : '')),
      updateStatus: (ticketId, status) => apiPost('/api/kds/status', { ticketId, status }),
      reprintTicket: (ticketId) => apiPost('/api/kds/reprint', { ticketId }),
      onTicketUpdated: () => () => {}
    },
    diagnostics: {
      getVersion: () => apiGet('/api/diagnostics/version'),
      exportSupportBundle: () => apiPost('/api/diagnostics/support-bundle')
    }
  };
})();
