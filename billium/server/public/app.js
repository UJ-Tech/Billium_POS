/* Demo client for the Billium auth server.
   Shows the full flow and how the JWT is persisted by token-store.js. */
(function () {
  'use strict';

  var TS = window.BilliumTokenStore;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var toastEl = $('#toast');
  var toastTimer = null;

  function toast(message, kind) {
    toastEl.textContent = message;
    toastEl.className = 'toast show ' + (kind === 'bad' ? 'bad' : 'ok');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 4200);
  }

  function setTab(name) {
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('is-active', tab.dataset.tab === name);
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('is-active', panel.dataset.panel === name);
    });
  }

  function formatDate(iso) {
    if (!iso) return '—';
    var date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }

  function remainingLabel(iso) {
    var ms = Date.parse(iso) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return 'Expired';
    var days = Math.floor(ms / 86400000);
    var hours = Math.floor((ms % 86400000) / 3600000);
    return days + 'd ' + hours + 'h left';
  }

  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    })
      .then(function (res) { return res.json(); })
      .catch(function () {
        return { ok: false, error: { code: 'NETWORK', message: 'Cannot reach the auth server. Is it running?' } };
      });
  }

  function showError(result) {
    var message = (result && result.error && result.error.message) || 'Request failed.';
    toast(message, 'bad');
  }

  function renderSession() {
    var session = TS.getSession();
    var authed = Boolean(session && TS.isAuthenticated());
    var badge = $('#session-badge');

    $('#session-empty').hidden = authed;
    $('#session-content').hidden = !authed;

    if (!authed) {
      badge.textContent = session ? 'Expired' : 'Signed out';
      badge.className = 'pill pill-muted';
      return;
    }

    var user = session.user || {};
    badge.textContent = 'Authenticated';
    badge.className = 'pill pill-ok';

    $('#session-avatar').textContent = (user.name || user.email || '?').charAt(0);
    $('#session-name').textContent = user.name || '—';
    $('#session-email').textContent = user.email || '—';

    var provider = user.emailProvider;
    $('#meta-provider').textContent = provider
      ? (provider.label + ' (' + provider.id + ')')
      : '—';
    $('#meta-created').textContent = formatDate(user.createdAt || session.createdAt);
    $('#meta-issued').textContent = formatDate(session.issuedAt);
    $('#meta-expires').textContent = formatDate(session.expiresAt);
    $('#meta-remaining').textContent = remainingLabel(session.expiresAt);

    var token = session.token || '';
    $('#token-preview').textContent =
      token.length > 44 ? token.slice(0, 24) + '…' + token.slice(-16) : token;
  }

  function debounce(fn, wait) {
    var timer;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, wait);
    };
  }

  function attachProviderCheck(inputSelector, badgeSelector) {
    var input = $(inputSelector);
    var badge = $(badgeSelector);

    var run = debounce(function () {
      var email = input.value.trim();
      if (!email) {
        badge.textContent = 'Enter an email to detect provider…';
        badge.className = 'provider';
        return;
      }
      post('/api/auth/validate-email', { email: email }).then(function (result) {
        if (!result.ok) return;
        var data = result.data;
        if (!data.valid) {
          badge.textContent = '✕ ' + data.error;
          badge.className = 'provider invalid';
          return;
        }
        if (data.provider.known) {
          badge.textContent =
            '✓ ' + data.provider.label + ' matched by regex "' + data.provider.id +
            '" (domain ' + data.provider.domain + ')';
          badge.className = 'provider known';
        } else {
          badge.textContent = data.accepted
            ? 'Custom domain ' + data.provider.domain + ' (provider "other", allowed)'
            : 'Custom domain ' + data.provider.domain + ' blocked by strict provider mode';
          badge.className = 'provider custom';
        }
      });
    }, 250);

    input.addEventListener('input', run);
  }

  // Tabs + shortcuts
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () { setTab(tab.dataset.tab); });
  });
  document.querySelectorAll('[data-goto]').forEach(function (btn) {
    btn.addEventListener('click', function () { setTab(btn.dataset.goto); });
  });

  // Sign up
  $('#form-signup').addEventListener('submit', function (event) {
    event.preventDefault();
    var form = event.target;
    var button = form.querySelector('button[type="submit"]');
    var payload = Object.fromEntries(new FormData(form).entries());

    button.disabled = true;
    post('/api/auth/register', payload).then(function (result) {
      button.disabled = false;
      if (!result.ok) return showError(result);

      TS.setSession(result.data);
      renderSession();
      form.reset();
      $('#provider-signup').textContent = 'Enter an email to detect provider…';
      $('#provider-signup').className = 'provider';
      toast(
        'Account created. JWT stored in localStorage; expires ' +
          formatDate(result.data.expiresAt) + ' (7 days).'
      );
    });
  });

  // Log in
  $('#form-login').addEventListener('submit', function (event) {
    event.preventDefault();
    var form = event.target;
    var button = form.querySelector('button[type="submit"]');
    var payload = Object.fromEntries(new FormData(form).entries());

    button.disabled = true;
    post('/api/auth/login', payload).then(function (result) {
      button.disabled = false;
      if (!result.ok) return showError(result);

      TS.setSession(result.data);
      renderSession();
      form.reset();
      toast('Logged in. Token expires ' + formatDate(result.data.expiresAt) + '.');
    });
  });

  // Forgot password
  $('#form-forgot').addEventListener('submit', function (event) {
    event.preventDefault();
    var form = event.target;
    var button = form.querySelector('button[type="submit"]');
    var resultBox = $('#forgot-result');
    var payload = Object.fromEntries(new FormData(form).entries());

    resultBox.hidden = true;
    resultBox.textContent = '';
    button.disabled = true;

    post('/api/auth/forgot-password', payload).then(function (result) {
      button.disabled = false;
      if (!result.ok) return showError(result);

      var data = result.data;
      toast(data.message);

      if (!data.resetToken) return;

      resultBox.hidden = false;
      var line = document.createElement('div');
      line.textContent =
        'Dev token created ' + formatDate(data.createdAt) +
        ', expires ' + formatDate(data.expiresAt) + '.';
      var code = document.createElement('code');
      code.textContent = data.resetToken;
      var use = document.createElement('button');
      use.type = 'button';
      use.className = 'btn btn-secondary';
      use.textContent = 'Use this token';
      use.addEventListener('click', function () {
        $('#reset-token').value = data.resetToken;
        setTab('reset');
        toast('Token loaded into the reset form.');
      });
      resultBox.appendChild(line);
      resultBox.appendChild(code);
      resultBox.appendChild(use);
    });
  });

  // Reset password
  $('#form-reset').addEventListener('submit', function (event) {
    event.preventDefault();
    var form = event.target;
    var button = form.querySelector('button[type="submit"]');
    var payload = Object.fromEntries(new FormData(form).entries());

    button.disabled = true;
    post('/api/auth/reset-password', payload).then(function (result) {
      button.disabled = false;
      if (!result.ok) return showError(result);

      TS.clear();
      renderSession();
      form.reset();
      setTab('login');
      toast('Password updated. Older tokens were revoked; log in again.');
    });
  });

  // Verify stored session
  $('#verify-session').addEventListener('click', function () {
    TS.authFetch('/api/auth/session')
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result.ok) {
          toast('Session valid for ' + result.data.user.email + '.');
          renderSession();
        } else {
          TS.clear();
          renderSession();
          showError(result);
        }
      })
      .catch(function () { toast('Cannot reach the auth server.', 'bad'); });
  });

  // Log out
  $('#logout').addEventListener('click', function () {
    fetch('/api/auth/logout', { method: 'POST' }).catch(function () {});
    TS.clear();
    renderSession();
    toast('Logged out. Token removed from localStorage.');
  });

  // Health indicator
  fetch('/api/health')
    .then(function (res) { return res.json(); })
    .then(function (result) {
      var health = $('#health');
      if (result.ok) {
        health.textContent =
          'Server OK · token ' + result.data.tokenTtlDays + 'd · reset ' +
          result.data.resetTokenTtlDays + 'd';
        health.className = 'pill pill-ok';
      }
    })
    .catch(function () {
      var health = $('#health');
      health.textContent = 'Server offline';
      health.className = 'pill pill-bad';
    });

  attachProviderCheck('#signup-email', '#provider-signup');
  attachProviderCheck('#forgot-email', '#provider-forgot');

  TS.onChange(renderSession);
  renderSession();

  // Support /?resetToken=... links produced by forgot-password.
  var resetToken = new URL(window.location.href).searchParams.get('resetToken');
  if (resetToken) {
    $('#reset-token').value = resetToken;
    setTab('reset');
  }
})();
