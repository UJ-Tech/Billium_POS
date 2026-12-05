/* Client-side token store for Billium.
   Persists the JWT + user in localStorage so the token survives reloads.
   Works in the browser and exposes a tiny API for the Electron renderer too.

   Usage:
     BilliumTokenStore.setSession(dataFromLoginOrRegister);
     BilliumTokenStore.getToken();
     BilliumTokenStore.isAuthenticated();
     const res = await BilliumTokenStore.authFetch('/api/auth/session');
     BilliumTokenStore.clear(); */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BilliumTokenStore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'billium.auth.session.v1';
  var CHANGE_EVENT = 'billium:auth-changed';
  var memory = {};
  var listeners = [];

  function getStorage() {
    try {
      if (typeof localStorage !== 'undefined') {
        var probe = STORAGE_KEY + '.probe';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch (_err) {
      /* private mode / no storage: fall back to memory */
    }
    return {
      getItem: function (k) {
        return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null;
      },
      setItem: function (k, v) {
        memory[k] = String(v);
      },
      removeItem: function (k) {
        delete memory[k];
      }
    };
  }

  var storage = getStorage();

  function base64UrlDecode(input) {
    var padded = String(input).replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4) padded += '=';
    if (typeof atob === 'function') {
      var binary = atob(padded);
      var bytes = new Array(binary.length);
      for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return decodeURIComponent(bytes.map(function (b) {
        return '%' + ('00' + b.toString(16)).slice(-2);
      }).join(''));
    }
    return Buffer.from(padded, 'base64').toString('utf8');
  }

  function decodeJwt(token) {
    try {
      var parts = String(token || '').split('.');
      if (parts.length !== 3) return null;
      return JSON.parse(base64UrlDecode(parts[1]));
    } catch (_err) {
      return null;
    }
  }

  function emit() {
    var snapshot = getSession();
    listeners.slice().forEach(function (cb) {
      try {
        cb(snapshot);
      } catch (_err) {
        /* listener errors must not break auth */
      }
    });
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: snapshot }));
      }
    } catch (_err) {
      /* ignore */
    }
  }

  function getSession() {
    var raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_err) {
      storage.removeItem(STORAGE_KEY);
      return null;
    }
  }

  function getToken() {
    var session = getSession();
    return session && !isExpired(session) ? session.token : null;
  }

  function getUser() {
    var session = getSession();
    return session ? session.user : null;
  }

  function isExpired(session) {
    if (!session || !session.token) return true;
    var expMs = session.expiresAt ? Date.parse(session.expiresAt) : NaN;
    if (!Number.isFinite(expMs)) {
      var payload = decodeJwt(session.token);
      expMs = payload && payload.exp ? payload.exp * 1000 : NaN;
    }
    return !Number.isFinite(expMs) || Date.now() >= expMs;
  }

  function isAuthenticated() {
    var session = getSession();
    return Boolean(session && session.token && !isExpired(session));
  }

  function setSession(payload) {
    if (!payload || !payload.token) throw new Error('setSession requires a token');
    var decoded = decodeJwt(payload.token) || {};
    var expiresAt =
      payload.expiresAt ||
      (decoded.exp ? new Date(decoded.exp * 1000).toISOString() : null);

    var session = {
      token: payload.token,
      tokenType: payload.tokenType || 'Bearer',
      issuedAt: payload.issuedAt || (decoded.iat ? new Date(decoded.iat * 1000).toISOString() : null),
      expiresAt: expiresAt,
      createdAt: payload.createdAt || (payload.user && payload.user.createdAt) || null,
      user: payload.user || null
    };

    storage.setItem(STORAGE_KEY, JSON.stringify(session));
    emit();
    return session;
  }

  function clear() {
    storage.removeItem(STORAGE_KEY);
    emit();
  }

  function onChange(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function unsubscribe() {
      listeners = listeners.filter(function (fn) {
        return fn !== cb;
      });
    };
  }

  function authFetch(input, init) {
    var options = init || {};
    var headers = new Headers(options.headers || {});
    var token = getToken();
    if (token) headers.set('Authorization', 'Bearer ' + token);

    return fetch(input, Object.assign({}, options, { headers: headers })).then(function (res) {
      if (res.status === 401) clear();
      return res;
    });
  }

  function apiFetch(path, options) {
    var opts = options || {};
    var headers = new Headers(opts.headers || {});
    headers.set('Content-Type', 'application/json');
    var body = opts.body;
    return authFetch(path, {
      method: opts.method || (body ? 'POST' : 'GET'),
      headers: headers,
      body: typeof body === 'string' || body == null ? body : JSON.stringify(body)
    }).then(function (res) {
      return res.json().then(function (json) {
        return { status: res.status, body: json };
      });
    });
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (event) {
      if (event.key === STORAGE_KEY) emit();
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    CHANGE_EVENT: CHANGE_EVENT,
    getSession: getSession,
    getToken: getToken,
    getUser: getUser,
    setSession: setSession,
    clear: clear,
    isExpired: isExpired,
    isAuthenticated: isAuthenticated,
    decodeJwt: decodeJwt,
    onChange: onChange,
    authFetch: authFetch,
    apiFetch: apiFetch
  };
});
