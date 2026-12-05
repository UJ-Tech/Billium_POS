(function () {
  'use strict';

  const ROUTES = {
    welcome: '01_welcome_activation',
    dashboard: '02_dashboard_overview',
    pos: '03_pos_order_entry',
    'held-orders': '04_held_orders_recall',
    receipt: '05_receipt_preview_print',
    menu: '06_menu_management',
    history: '07_transaction_history',
    report: '08_sales_report_export',
    settings: '09_settings_printer_backup',
    help: '10_help_about_diagnostics',
    kds: '11_kds_kitchen_display',
    auth: 'auth'
  };

  const api = window.billiumAPI || null;
  const hasLiveBackend = Boolean(api && api.__bridgeMode !== 'offline-file');

  const isInIframe = (function () {
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  })();

  function ensureToast() {
    let toast = document.getElementById('billium-nav-toast');
    if (toast) return toast;

    const style = document.createElement('style');
    style.textContent =
      '#billium-nav-toast{' +
      'position:fixed;right:20px;bottom:20px;z-index:9999;' +
      'background:#0f172a;color:#f8fafc;padding:10px 16px;border-radius:10px;' +
      'font-family:Inter,"Segoe UI",system-ui,sans-serif;font-size:13px;font-weight:600;' +
      'box-shadow:0 10px 25px rgba(15,23,42,.24);border:1px solid #334155;' +
      'opacity:0;transform:translateY(8px);pointer-events:none;' +
      'transition:opacity .18s ease,transform .18s ease;' +
      '}' +
      '#billium-nav-toast.show{opacity:1;transform:translateY(0);}';
    document.head.appendChild(style);

    toast = document.createElement('div');
    toast.id = 'billium-nav-toast';
    document.body.appendChild(toast);
    return toast;
  }

  let toastTimer = null;
  function showToast(message) {
    if (isInIframe) return;
    const toast = ensureToast();
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('show');
    }, 2200);
  }

  function navigateTo(route, query) {
    const folder = ROUTES[route];
    if (!folder) return;

    if (isInIframe) {
      try {
        window.parent.postMessage({ type: 'billium:route', route: route }, '*');
      } catch (_) {}
      return;
    }

    if (route === 'kds' && window.billiumDesktop && window.billiumDesktop.openKdsWindow && !window.location.pathname.includes('11_kds_kitchen_display')) {
      window.billiumDesktop.openKdsWindow();
      return;
    }

    window.location.href = '../' + folder + '/code.html' + (query || '');
  }

  function parseRupees(text) {
    const m = String(text || '').replace(/,/g, '').match(/[\d.]+/);
    return m ? parseFloat(m[0]) : 0;
  }

  function formatRupees(val) {
    return '₹' + Number(val || 0).toFixed(2);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const path = window.location.pathname;
  const pageTitle = document.title || '';
  const isDashboardPage =
    path.includes('02_dashboard_overview') || pageTitle.includes('Dashboard Overview');

  const isWelcomePage = path.includes('01_welcome_activation') || Boolean(document.getElementById('splash-stage'));
  const isAuthPage = path.includes('/auth/') || path.includes('\\auth\\') || pageTitle.includes('Login');

  let razorpaySdkPromise = null;
  function loadRazorpaySdk() {
    if (typeof window.Razorpay === 'function') return Promise.resolve(window.Razorpay);
    if (razorpaySdkPromise) return razorpaySdkPromise;
    razorpaySdkPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = function () {
        if (typeof window.Razorpay === 'function') resolve(window.Razorpay);
        else reject(new Error('Razorpay SDK failed to initialize.'));
      };
      script.onerror = function () {
        razorpaySdkPromise = null;
        reject(new Error('Unable to load Razorpay Checkout (check internet connection).'));
      };
      document.head.appendChild(script);
    });
    return razorpaySdkPromise;
  }

  function initiateSubscriptionPayment(planId, callbacks) {
    const cb = callbacks || {};
    const onActivated = cb.onActivated || function () {};
    const onError = cb.onError || function (msg) { showToast(msg); };

    if (!hasLiveBackend || !api || !api.license || !api.license.createRazorpayOrder) {
      onError('Backend server is required for Razorpay payments.');
      return Promise.resolve({ ok: false });
    }

    showToast('Creating Razorpay order…');
    return api.license.createRazorpayOrder({ plan: planId }).then(function (orderRes) {
      if (!orderRes || !orderRes.ok || !orderRes.data) {
        const errMsg = (orderRes && orderRes.error && orderRes.error.message) || 'Could not start Razorpay payment.';
        onError(errMsg);
        return orderRes;
      }

      const d = orderRes.data;
      return loadRazorpaySdk().then(function (RazorpayCtor) {
        return new Promise(function (resolve) {
          const rzp = new RazorpayCtor({
            key: d.keyId,
            amount: d.amount,
            currency: d.currency || 'INR',
            name: 'Billium POS & KDS',
            description: (d.plan && d.plan.label) || 'Subscription Plan',
            order_id: d.orderId,
            prefill: d.prefill || {},
            theme: { color: '#4f46e5' },
            handler: function (rzpResponse) {
              showToast('Verifying Razorpay payment…');
              api.license.verifyRazorpayPayment({
                plan: planId,
                razorpay_order_id: rzpResponse.razorpay_order_id,
                razorpay_payment_id: rzpResponse.razorpay_payment_id,
                razorpay_signature: rzpResponse.razorpay_signature
              }).then(function (verifyRes) {
                if (!verifyRes || !verifyRes.ok || !verifyRes.data) {
                  const vMsg = (verifyRes && verifyRes.error && verifyRes.error.message) || 'Payment verification failed.';
                  onError(vMsg);
                  resolve(verifyRes);
                  return;
                }
                const lic = verifyRes.data.license;
                if (lic) {
                  currentLicense = lic;
                  applyLicensePill(lic);
                }
                onActivated(verifyRes.data);
                resolve(verifyRes);
              });
            },
            modal: {
              ondismiss: function () {
                if (typeof cb.onDismiss === 'function') cb.onDismiss();
                resolve({ ok: false, dismissed: true });
              }
            }
          });
          rzp.on('payment.failed', function (errEvt) {
            const desc = errEvt && errEvt.error && errEvt.error.description ? errEvt.error.description : 'Razorpay payment failed.';
            onError(desc);
            resolve({ ok: false, error: { code: 'PAYMENT_FAILED', message: desc } });
          });
          rzp.open();
        });
      }).catch(function (sdkErr) {
        onError(sdkErr && sdkErr.message ? sdkErr.message : 'Unable to load Razorpay Checkout.');
        return { ok: false };
      });
    });
  }

  function showSubscriptionGate(licData) {
    if (isInIframe || isWelcomePage || isAuthPage) return;
    if (document.getElementById('billium-sub-gate')) return;

    const isTrialExpiry = !licData || !licData.plan || licData.plan === 'trial-5-day';
    const badgeText = isTrialExpiry ? '5-Day Trial Expired' : (escapeHtml(licData.planLabel || 'Subscription') + ' Expired');
    const headingText = isTrialExpiry ? 'Subscription Required to Continue' : 'Renew Subscription to Continue';
    const userPart = licData && licData.licenseeName ? ' for <strong>' + escapeHtml(licData.licenseeName) + '</strong>' : '';
    const descHtml = isTrialExpiry
      ? 'Your 5-day free trial' + userPart + ' has ended. Choose a subscription plan below to unlock POS, KDS, Reports, and Backups.'
      : 'Your <strong>' + escapeHtml(licData.planLabel || 'Pro') + '</strong> subscription' + userPart + ' has ended. Renew or choose a plan below to unlock POS, KDS, Reports, and Backups.';

    const overlay = document.createElement('div');
    overlay.id = 'billium-sub-gate';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);' +
      'display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,"Segoe UI",system-ui,sans-serif;';

    overlay.innerHTML =
      '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;max-width:480px;width:100%;padding:28px;box-shadow:0 25px 60px rgba(15,23,42,0.28);">' +
      '<span class="pill pill-danger" style="margin-bottom:12px;">' + badgeText + '</span>' +
      '<h2 style="font-size:22px;font-weight:800;margin-bottom:8px;color:#0f172a;">' + headingText + '</h2>' +
      '<p style="font-size:13.5px;color:#475569;margin-bottom:18px;">' + descHtml + '</p>' +
      '<div style="display:grid;gap:10px;margin-bottom:16px;">' +
      '<button type="button" class="btn btn-outline js-buy-plan" data-plan="pro-quarterly" style="justify-content:space-between;width:100%;"><span>3 Month Plan (90 Days)</span><strong>₹1,299 / 3 mo</strong></button>' +
      '<button type="button" class="btn btn-primary js-buy-plan" data-plan="pro-yearly" style="justify-content:space-between;width:100%;"><span>1 Year Plan (Best Value)</span><strong>₹3,999 / yr</strong></button>' +
      '<button type="button" class="btn btn-outline" disabled aria-disabled="true" style="justify-content:space-between;width:100%;opacity:0.62;cursor:not-allowed;background:#f8fafc;"><span>Lifetime Plan</span><span class="pill pill-neutral" style="padding:3px 9px;font-size:11px;">Coming Soon</span></button>' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#64748b;">' +
      '<a href="../auth/code.html" style="color:#4f46e5;font-weight:600;text-decoration:none;">Switch Account</a>' +
      '<a href="../01_welcome_activation/code.html" style="color:#475569;text-decoration:none;">Welcome Screen</a>' +
      '</div></div>';

    document.body.appendChild(overlay);
    overlay.querySelectorAll('.js-buy-plan').forEach(function (btn) {
      btn.addEventListener('click', function () {
        initiateSubscriptionPayment(btn.dataset.plan, {
          onActivated: function () {
            overlay.remove();
            showToast('Razorpay payment verified! Subscription unlocked.');
            setTimeout(function () { window.location.reload(); }, 500);
          }
        });
      });
    });
  }

  let isAuthenticated = (function () {
    try {
      const raw = localStorage.getItem('billium.auth.session.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.token && (!parsed.expiresAt || Date.now() < Date.parse(parsed.expiresAt))) {
          return true;
        }
      }
    } catch (_) {}
    try {
      return sessionStorage.getItem('billium_local_authed') === '1';
    } catch (_) {
      return false;
    }
  })();
  let currentLicense = null;

  function formatTopbarNow() {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = months[now.getMonth()];
    const y = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return d + ' ' + m + ' ' + y + ' • ' + hh + ':' + min;
  }

  function formatIsoToday() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function applyAuthenticatedChrome() {
    if (!isAuthenticated) return;
    const clockPill = document.querySelector('.topbar-right .pill-neutral.tabular');
    if (clockPill) clockPill.textContent = formatTopbarNow();

    if (hasLiveBackend && api.settings) {
      api.settings.get().then(function (settingsRes) {
        if (!isAuthenticated) return;
        const s = settingsRes && settingsRes.ok && settingsRes.data ? settingsRes.data : {};
        const shopName = (s.shopName && String(s.shopName).trim()) || 'My Store';
        document.querySelectorAll('.brand-name').forEach(function (el) {
          el.textContent = shopName;
        });
        const kdsTitle = document.querySelector('.kds-top > div:first-child > div:last-child > div:first-child');
        if (kdsTitle && kdsTitle.textContent.includes('Billium KDS')) {
          kdsTitle.textContent = 'Billium KDS — ' + shopName;
        }
      }).catch(function () {});
    }

    if (hasLiveBackend && api.order && api.order.getCurrentShift) {
      api.order.getCurrentShift().then(function (shiftRes) {
        if (!isAuthenticated || !shiftRes || !shiftRes.ok || !shiftRes.data) return;
        const sh = shiftRes.data;
        const shiftPill = Array.from(document.querySelectorAll('.topbar-right .pill')).find(function (p) {
          return p.textContent.includes('Shift');
        });
        if (shiftPill) {
          const isOpen = sh.open !== false;
          shiftPill.className = isOpen ? 'pill pill-ok' : 'pill pill-neutral';
          shiftPill.textContent = 'Shift #' + (sh.shiftNumber || 1) + (isOpen ? ' Open' : ' Closed');
        }
      }).catch(function () {});
    }
  }

  function applyLicensePill(lic) {
    if (!lic) return;
    const modePill = document.querySelector('.topbar-right .pill-demo, .topbar-right .pill-ok, .topbar-right .pill-danger');
    // Match specifically the license pill (not Shift #14 Open)
    const pills = Array.from(document.querySelectorAll('.topbar-right .pill'));
    const targetPill = pills.find(function (p) {
      const t = p.textContent;
      return t.includes('Demo') || t.includes('Trial') || t.includes('Licensed') || t.includes('Subscribed');
    }) || modePill;
    if (!targetPill) return;
    if (lic.mode === 'licensed') {
      targetPill.className = 'pill pill-ok';
      const label = lic.planLabel || lic.plan || 'Pro';
      const dur = lic.daysRemaining != null ? ' • ' + lic.daysRemaining + 'd left' : ' • Lifetime';
      targetPill.textContent = 'Subscribed (' + label + dur + ')';
    } else if (lic.expired || lic.mode === 'expired') {
      targetPill.className = 'pill pill-danger';
      const isTrial = !lic.plan || lic.plan === 'trial-5-day';
      targetPill.textContent = isTrial ? 'Trial Expired — Upgrade' : 'Subscription Expired — Renew';
    } else {
      const days = lic.daysRemaining != null ? lic.daysRemaining : 5;
      targetPill.className = 'pill pill-demo';
      targetPill.textContent = '5-Day Trial • ' + days + 'd left';
    }
  }

  function showAuthModal(onSuccess, noticeMsg) {
    if (isInIframe) return;
    const existing = document.getElementById('billium-auth-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'billium-auth-modal';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,0.65);backdrop-filter:blur(4px);' +
      'display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,"Segoe UI",system-ui,sans-serif;';

    overlay.innerHTML =
      '<div style="position:relative;background:#fff;border:1px solid #e2e8f0;border-radius:16px;max-width:460px;width:100%;padding:28px;box-shadow:0 25px 60px rgba(15,23,42,0.28);">' +
      '<button type="button" id="modal-auth-close" aria-label="Close sign in popup" title="Close" ' +
      'style="position:absolute;top:14px;right:14px;width:34px;height:34px;border-radius:9px;border:1px solid #e2e8f0;background:#f8fafc;color:#475569;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
      '</button>' +
      '<span class="pill pill-info" style="margin-bottom:10px;">Login Required</span>' +
      '<h2 style="font-size:20px;font-weight:800;color:#0f172a;margin-bottom:4px;">Sign in or start 5-day trial</h2>' +
      '<p style="font-size:13px;color:#475569;margin-bottom:14px;">Please log in or sign up to use Billium POS, Menu, Reports, KDS, and Settings features.</p>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#eef2f6;padding:4px;border-radius:10px;margin-bottom:14px;">' +
      '<button type="button" id="m-tab-login" style="min-height:36px;border:none;border-radius:8px;background:#fff;color:#0f172a;font-weight:600;cursor:pointer;box-shadow:0 1px 4px rgba(15,23,42,0.08);">Log In</button>' +
      '<button type="button" id="m-tab-signup" style="min-height:36px;border:none;border-radius:8px;background:transparent;color:#475569;font-weight:600;cursor:pointer;">Sign Up (5-Day Trial)</button>' +
      '</div>' +
      '<div id="m-auth-status" style="display:none;padding:9px 12px;border-radius:8px;font-size:12.5px;font-weight:600;margin-bottom:12px;"></div>' +
      '<form id="m-form-login" style="display:grid;gap:11px;">' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Email Address</label>' +
      '<input id="m-login-email" class="input" type="email" placeholder="you@gmail.com" required></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Password</label>' +
      '<input id="m-login-pw" class="input" type="password" placeholder="Enter your password" required></div>' +
      '<button type="submit" class="btn btn-primary" style="width:100%;">Log In &amp; Continue</button>' +
      '<div style="font-size:11.5px;color:#64748b;text-align:center;">New here? Switch to Sign Up to start your 5-day trial.</div>' +
      '</form>' +
      '<form id="m-form-signup" style="display:none;gap:11px;">' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Full Name</label>' +
      '<input id="m-su-name" class="input" type="text" placeholder="Aarav Mehta" minlength="2" required></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Email Address</label>' +
      '<input id="m-su-email" class="input" type="email" placeholder="you@gmail.com" required></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Role</label>' +
      '<select id="m-su-role" class="select"><option value="cashier">Cashier</option><option value="manager">Store Manager</option><option value="kitchen">Kitchen Staff</option></select></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:4px;">Password (8+ chars, letter + number)</label>' +
      '<input id="m-su-pw" class="input" type="password" minlength="8" placeholder="e.g. Billium123" required></div>' +
      '<button type="submit" class="btn btn-success" style="width:100%;">Create Account &amp; Start 5-Day Trial</button>' +
      '</form>' +
      '</div>';

    document.body.appendChild(overlay);

    const closeBtn = document.getElementById('modal-auth-close');
    const tabLogin = document.getElementById('m-tab-login');
    const tabSignup = document.getElementById('m-tab-signup');
    const formLogin = document.getElementById('m-form-login');
    const formSignup = document.getElementById('m-form-signup');
    const statusBox = document.getElementById('m-auth-status');

    function setModalStatus(kind, msg) {
      if (!msg) {
        statusBox.style.display = 'none';
        return;
      }
      statusBox.style.display = 'block';
      if (kind === 'ok') {
        statusBox.style.background = '#dcfce7';
        statusBox.style.color = '#15803d';
        statusBox.style.border = '1px solid #bbf7d0';
      } else {
        statusBox.style.background = '#fee2e2';
        statusBox.style.color = '#b91c1c';
        statusBox.style.border = '1px solid #fecaca';
      }
      statusBox.textContent = msg;
    }

    function setTab(mode) {
      const isSu = mode === 'signup';
      tabLogin.style.background = isSu ? 'transparent' : '#fff';
      tabLogin.style.color = isSu ? '#475569' : '#0f172a';
      tabLogin.style.boxShadow = isSu ? 'none' : '0 1px 4px rgba(15,23,42,0.08)';
      tabSignup.style.background = isSu ? '#fff' : 'transparent';
      tabSignup.style.color = isSu ? '#0f172a' : '#475569';
      tabSignup.style.boxShadow = isSu ? '0 1px 4px rgba(15,23,42,0.08)' : 'none';
      formLogin.style.display = isSu ? 'none' : 'grid';
      formSignup.style.display = isSu ? 'grid' : 'none';
      setModalStatus('', '');
    }

    tabLogin.addEventListener('click', function () { setTab('login'); });
    tabSignup.addEventListener('click', function () { setTab('signup'); });

    function closeModal() {
      overlay.remove();
      document.removeEventListener('keydown', onEsc);
    }
    function onEsc(ev) {
      if (ev.key === 'Escape') closeModal();
    }
    document.addEventListener('keydown', onEsc);
    closeBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeModal();
    });

    if (noticeMsg) {
      setModalStatus('err', noticeMsg);
    }

    function handleSuccess(lic, msg) {
      isAuthenticated = true;
      currentLicense = lic || null;
      try { sessionStorage.setItem('billium_local_authed', '1'); } catch (_) {}
      if (lic) applyLicensePill(lic);
      syncAuthButtons();
      hydrateWorkspace();
      startSessionWatcher();
      setModalStatus('ok', msg);
      setTimeout(function () {
        closeModal();
        if (lic && lic.expired) {
          showSubscriptionGate(lic);
        } else if (typeof onSuccess === 'function') {
          onSuccess();
        }
      }, 350);
    }

    formLogin.addEventListener('submit', function (ev) {
      ev.preventDefault();
      const email = document.getElementById('m-login-email').value;
      const password = document.getElementById('m-login-pw').value;
      if (!hasLiveBackend || !api || !api.auth) {
        handleSuccess(null, 'Signed in (offline preview).');
        return;
      }
      api.auth.login({ email: email, password: password }).then(function (res) {
        if (!res || !res.ok) {
          setModalStatus('err', (res && res.error && res.error.message) || 'Invalid credentials');
          return;
        }
        handleSuccess(res.data && res.data.license, 'Signed in as ' + res.data.user.name);
      });
    });

    formSignup.addEventListener('submit', function (ev) {
      ev.preventDefault();
      const name = document.getElementById('m-su-name').value;
      const email = document.getElementById('m-su-email').value;
      const role = document.getElementById('m-su-role').value;
      const password = document.getElementById('m-su-pw').value;
      if (!hasLiveBackend || !api || !api.auth) {
        handleSuccess(null, '5-day trial started (offline preview).');
        return;
      }
      api.auth.signup({ name: name, email: email, role: role, password: password }).then(function (res) {
        if (!res || !res.ok) {
          setModalStatus('err', (res && res.error && res.error.message) || 'Signup failed');
          return;
        }
        handleSuccess(res.data && res.data.license, 'Account created! 5-day free trial started.');
      });
    });
  }

  function withAuthGate(actionFn) {
    if (isInIframe) return actionFn();
    if (!hasLiveBackend || !api || !api.auth) {
      let localAuthed = false;
      try { localAuthed = sessionStorage.getItem('billium_local_authed') === '1'; } catch (_) {}
      if (!localAuthed) {
        showAuthModal(actionFn);
        return Promise.resolve({ ok: false, gated: true });
      }
      return Promise.resolve(actionFn());
    }

    return api.auth.session().then(function (sess) {
      const authed = Boolean(sess && sess.ok && sess.data && sess.data.authenticated);
      isAuthenticated = authed;
      const lic = sess && sess.ok && sess.data ? sess.data.license : null;
      if (!authed) {
        if (sess && sess.data && sess.data.reason === 'SESSION_SUPERSEDED') {
          handleForcedRemoteLogout(sess.data.message);
        } else {
          showAuthModal(actionFn);
        }
        return { ok: false, gated: true };
      }
      if (lic && (lic.expired || lic.mode === 'expired')) {
        showSubscriptionGate(lic);
        return { ok: false, gated: true };
      }
      return Promise.resolve(actionFn()).then(function (res) {
        if (res && !res.ok && res.error) {
          if (res.error.code === 'AUTH_REQUIRED') {
            isAuthenticated = false;
            syncAuthButtons();
            showAuthModal(actionFn);
          } else if (res.error.code === 'TRIAL_EXPIRED') {
            showSubscriptionGate(lic);
          }
        }
        return res;
      });
    });
  }

  function performLogout() {
    stopSessionStream();
    const finish = function () {
      isAuthenticated = false;
      currentLicense = null;
      try {
        sessionStorage.removeItem('billium_local_authed');
        localStorage.removeItem('billium.auth.session.v1');
      } catch (_) {}
      const gate = document.getElementById('billium-sub-gate');
      if (gate) gate.remove();
      syncAuthButtons();
      if (hasLiveBackend && api && api.license) {
        api.license.getStatus().then(function (r) {
          if (r && r.ok && r.data) applyLicensePill(r.data);
        }).catch(function () {});
      }
      showToast('Logged out successfully');
    };
    if (hasLiveBackend && api && api.auth && api.auth.logout) {
      return api.auth.logout().then(finish).catch(finish);
    }
    finish();
    return Promise.resolve();
  }

  function syncAuthButtons() {
    document.querySelectorAll('.billium-auth-btn').forEach(function (btn) {
      const isKds = btn.classList.contains('billium-auth-kds');
      if (isAuthenticated) {
        btn.title = 'Log Out';
        btn.setAttribute('aria-label', 'Log Out');
        if (isKds) {
          btn.style.cssText = 'background:#3f1d24;color:#fecaca;border-color:#7f1d1d;';
          btn.innerHTML = 'Log Out';
        } else {
          btn.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-weight:600;font-size:13px;cursor:pointer;transition:background .15s ease;';
          btn.innerHTML =
            '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg> <span>Log Out</span>';
        }
      } else {
        btn.title = 'Sign In';
        btn.setAttribute('aria-label', 'Sign In');
        if (isKds) {
          btn.style.cssText = 'background:#1e293b;color:#e2e8f0;border-color:#334155;';
          btn.innerHTML = 'Sign In';
        } else {
          btn.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;border-radius:10px;background:var(--primary-soft);border:1px solid #c7d2fe;color:var(--primary);font-weight:600;font-size:13px;cursor:pointer;transition:background .15s ease;';
          btn.innerHTML =
            '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg> <span>Sign In</span>';
        }
      }
    });
  }

  function initAuthButtonUI() {
    if (!hasLiveBackend) {
      try { isAuthenticated = sessionStorage.getItem('billium_local_authed') === '1'; } catch (_) {}
    }
    const navFooter = document.querySelector('.sidebar .nav-footer');
    if (navFooter && !navFooter.querySelector('.billium-auth-btn')) {
      const authBtn = document.createElement('button');
      authBtn.type = 'button';
      authBtn.className = 'billium-auth-btn';
      authBtn.addEventListener('click', function () {
        if (isAuthenticated) {
          performLogout();
        } else {
          showAuthModal();
        }
      });
      navFooter.appendChild(authBtn);
    }

    const kdsActions = document.querySelector('.kds-top > div:last-child');
    if (kdsActions && !kdsActions.querySelector('.billium-auth-btn')) {
      const kdsAuthBtn = document.createElement('button');
      kdsAuthBtn.type = 'button';
      kdsAuthBtn.className = 'btn btn-sm btn-outline billium-auth-btn billium-auth-kds';
      kdsAuthBtn.addEventListener('click', function () {
        if (isAuthenticated) {
          performLogout();
        } else {
          showAuthModal();
        }
      });
      kdsActions.appendChild(kdsAuthBtn);
    }

    syncAuthButtons();
  }

  // Sync topbar shop/mode pills, auth status & 5-day trial status from billium backend
  if (hasLiveBackend && api.license) {
    Promise.all([
      api.license.getStatus(),
      api.auth && api.auth.session ? api.auth.session() : Promise.resolve(null)
    ])
      .then(function (results) {
        const licRes = results[0];
        const sessRes = results[1];
        const prevAuth = isAuthenticated;
        if (sessRes && sessRes.ok && sessRes.data) {
          isAuthenticated = Boolean(sessRes.data.authenticated);
          currentLicense = sessRes.data.license || null;
          syncAuthButtons();
          if (isAuthenticated && !prevAuth) {
            hydrateWorkspace();
            startSessionWatcher();
          } else if (isAuthenticated) {
            applyAuthenticatedChrome();
            startSessionWatcher();
          } else if (sessRes.data.reason === 'SESSION_SUPERSEDED') {
            showAuthModal(null, sessRes.data.message || 'Logged out because this account was signed in on another computer.');
          }
        }
        if (licRes && licRes.ok && licRes.data) {
          const lic = currentLicense || licRes.data;
          currentLicense = lic;
          applyLicensePill(lic);
          if (isAuthenticated && (lic.expired || lic.mode === 'expired')) {
            showSubscriptionGate(lic);
          }
        }
      })
      .catch(function () {});
  }

  // Real-time single-device session enforcement (SSE push + 3s poll + storage sync)
  let sessionEventSource = null;
  let sessionCheckTimer = null;

  function stopSessionStream() {
    if (sessionEventSource) {
      try { sessionEventSource.close(); } catch (_) {}
      sessionEventSource = null;
    }
    if (sessionCheckTimer) {
      clearInterval(sessionCheckTimer);
      sessionCheckTimer = null;
    }
  }

  function handleForcedRemoteLogout(message) {
    if (!isAuthenticated) return;
    stopSessionStream();
    isAuthenticated = false;
    currentLicense = null;
    try {
      sessionStorage.removeItem('billium_local_authed');
      localStorage.removeItem('billium.auth.session.v1');
    } catch (_) {}
    if (window.billiumDesktop && typeof window.billiumDesktop.clearSession === 'function') {
      try { window.billiumDesktop.clearSession(); } catch (_) {}
    }
    const gate = document.getElementById('billium-sub-gate');
    if (gate) gate.remove();
    syncAuthButtons();
    if (hasLiveBackend && api && api.license) {
      api.license.getStatus().then(function (r) {
        if (r && r.ok && r.data) applyLicensePill(r.data);
      }).catch(function () {});
    }
    const notice = message || 'Logged out because this account was signed in on another computer.';
    showToast(notice);
    showAuthModal(null, notice);
  }

  function runSingleSessionCheck() {
    if (!isAuthenticated || !hasLiveBackend || !api || !api.auth || !api.auth.checkSession) return;
    api.auth.checkSession().then(function (res) {
      if (res && res.ok && res.data && !res.data.authenticated) {
        if (res.data.reason === 'SESSION_SUPERSEDED') {
          handleForcedRemoteLogout(res.data.message);
        } else {
          handleForcedRemoteLogout('Your session ended. Please sign in again.');
        }
      }
    }).catch(function () {});
  }

  function startSessionWatcher() {
    if (isInIframe || isWelcomePage || isAuthPage || !isAuthenticated || !hasLiveBackend || !api || !api.auth) return;
    stopSessionStream();

    if (typeof window.EventSource === 'function' && typeof api.auth.getSessionStreamUrl === 'function') {
      const streamUrl = api.auth.getSessionStreamUrl();
      if (streamUrl) {
        try {
          sessionEventSource = new window.EventSource(streamUrl);
          sessionEventSource.addEventListener('session-revoked', function (ev) {
            let msg = 'Logged out because this account was signed in on another computer.';
            try {
              const payload = JSON.parse(ev.data || '{}');
              if (payload && payload.message) msg = payload.message;
            } catch (_) {}
            handleForcedRemoteLogout(msg);
          });
        } catch (_) {}
      }
    }

    sessionCheckTimer = setInterval(runSingleSessionCheck, 3000);
  }

  window.addEventListener('storage', function (ev) {
    if (ev.key === 'billium.auth.session.v1' && !ev.newValue && isAuthenticated) {
      handleForcedRemoteLogout('You were logged out.');
    }
  });
  window.addEventListener('focus', runSingleSessionCheck);

  if (isAuthenticated) {
    startSessionWatcher();
  }

  // Keep the 7-day inactivity session alive while the user actively uses the app
  (function initActivitySessionRefresh() {
    if (isInIframe || !hasLiveBackend || !api || !api.auth || !api.auth.session) return;
    const REFRESH_INTERVAL_MS = 15 * 60 * 1000;
    let lastRefreshMs = Date.now();
    let refreshing = false;

    function maybeRefreshSession() {
      if (!isAuthenticated || refreshing) return;
      const now = Date.now();
      if (now - lastRefreshMs < REFRESH_INTERVAL_MS) return;
      refreshing = true;
      lastRefreshMs = now;
      api.auth.session().then(function (res) {
        if (res && res.ok && res.data && !res.data.authenticated) {
          handleForcedRemoteLogout(res.data.message || 'Your session ended. Please log in again.');
        }
      }).catch(function () {}).finally(function () {
        refreshing = false;
      });
    }

    document.addEventListener('click', maybeRefreshSession, true);
    document.addEventListener('keydown', maybeRefreshSession, true);
    window.addEventListener('focus', maybeRefreshSession);
  })();

  // Click delegation for all [data-route], brand, and [data-action]
  document.addEventListener('click', function (e) {
    const routeEl = e.target.closest('[data-route]');
    if (routeEl) {
      if (!isInIframe) {
        // Let POS Hold / Send to Kitchen / Checkout buttons run their async API hooks
        if (routeEl.dataset.billiumHandled === 'true') return;
        e.preventDefault();
        navigateTo(routeEl.dataset.route);
      }
      return;
    }

    const brandEl = e.target.closest('.brand');
    if (brandEl && !isInIframe) {
      e.preventDefault();
      navigateTo('dashboard');
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (actionEl && !isInIframe) {
      e.preventDefault();
      const action = actionEl.dataset.action;
      if (action === 'generate-request') {
        if (hasLiveBackend && api.license) {
          api.license.generateDeviceRequest().then(function (res) {
            const fp = res && res.ok && res.data ? res.data.fingerprint : 'COUNTER01-WIN32-X64-I5';
            showToast('Exported device request for ' + fp);
          });
        } else {
          showToast('Exported device request for COUNTER01-WIN32-X64-I5');
        }
      } else {
        showToast('Action: ' + action);
      }
    }
  });

  const brandEl = document.querySelector('.brand');
  if (brandEl) {
    brandEl.style.cursor = 'pointer';
    brandEl.title = 'Go to Dashboard';
  }

  function initSidebarTray() {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;

    if (!document.getElementById('billium-sidebar-tray-css')) {
      const st = document.createElement('style');
      st.id = 'billium-sidebar-tray-css';
      st.textContent =
        '.sidebar{transition:width .2s cubic-bezier(.4,0,.2,1),padding .2s ease;}' +
        '.sidebar-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:14px;}' +
        '.sidebar-head .brand{padding:4px 6px;border-bottom:none;margin-bottom:0;min-width:0;flex:1;}' +
        '.sidebar-head .brand-name,.sidebar-head .brand-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
        '.sidebar-tray-btn{width:32px;height:32px;flex-shrink:0;border-radius:8px;border:1px solid var(--border);background:var(--surface-subtle);color:var(--text-sec);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s ease,color .15s ease,border-color .15s ease;}' +
        '.sidebar-tray-btn:hover{background:var(--primary-soft);color:var(--primary);border-color:#c7d2fe;}' +
        '.sidebar-tray-btn svg{transition:transform .2s ease;}' +
        '.sidebar.is-collapsed{width:72px;padding:16px 10px;}' +
        '.sidebar.is-collapsed .sidebar-head{flex-direction:column;align-items:center;gap:10px;padding-bottom:12px;}' +
        '.sidebar.is-collapsed .brand{flex:none;justify-content:center;padding:2px;}' +
        '.sidebar.is-collapsed .brand>div:last-child{display:none;}' +
        '.sidebar.is-collapsed .sidebar-tray-btn svg{transform:rotate(180deg);}' +
        '.sidebar.is-collapsed .nav-item{justify-content:center;padding:0;}' +
        '.sidebar.is-collapsed .nav-item span{display:none;}' +
        '.sidebar.is-collapsed .kds-launch-btn{padding:0;}' +
        '.sidebar.is-collapsed .kds-launch-btn span{display:none;}' +
        '.sidebar.is-collapsed .billium-auth-btn{padding:0;}' +
        '.sidebar.is-collapsed .billium-auth-btn span{display:none;}';
      document.head.appendChild(st);
    }

    const brand = sidebar.querySelector('.brand');
    let head = sidebar.querySelector('.sidebar-head');
    if (brand && !head) {
      head = document.createElement('div');
      head.className = 'sidebar-head';
      sidebar.insertBefore(head, brand);
      head.appendChild(brand);
    }

    let toggleBtn = sidebar.querySelector('.sidebar-tray-btn');
    if (!toggleBtn) {
      toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'sidebar-tray-btn';
      toggleBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
        '<polyline points="15 18 9 12 15 6"/><line x1="19" y1="6" x2="19" y2="18"/></svg>';
      if (head) head.appendChild(toggleBtn);
      else sidebar.insertBefore(toggleBtn, sidebar.firstChild);
    }

    sidebar.querySelectorAll('.nav-item').forEach(function (item) {
      const label = item.querySelector('span');
      if (label && !item.title) item.title = label.textContent.trim();
    });
    const kdsBtn = sidebar.querySelector('.kds-launch-btn');
    if (kdsBtn && !kdsBtn.title) kdsBtn.title = 'Open KDS Window';

    function setCollapsed(collapsed) {
      sidebar.classList.toggle('is-collapsed', collapsed);
      toggleBtn.setAttribute('aria-expanded', String(!collapsed));
      toggleBtn.setAttribute('aria-label', collapsed ? 'Open sidebar tray' : 'Close sidebar tray');
      toggleBtn.title = collapsed ? 'Open sidebar tray' : 'Close sidebar tray';
      try { localStorage.setItem('billium_sidebar_collapsed', collapsed ? '1' : '0'); } catch (_) {}
    }

    let initialCollapsed = false;
    try { initialCollapsed = localStorage.getItem('billium_sidebar_collapsed') === '1'; } catch (_) {}
    setCollapsed(initialCollapsed);

    toggleBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setCollapsed(!sidebar.classList.contains('is-collapsed'));
    });
  }

  initSidebarTray();
  initAuthButtonUI();

  // Global capture-phase feature gate: without login, any feature interaction opens the Login/Signup popup
  function initFeatureGate() {
    if (isInIframe || isWelcomePage || isAuthPage) return;

    function isAllowedChrome(target) {
      if (!target || typeof target.closest !== 'function') return true;
      if (target.closest('#billium-auth-modal, #billium-sub-gate, #billium-nav-toast')) return true;
      if (target.closest('.sidebar')) return true;
      if (target.closest('.kds-top [data-route="pos"]')) return true;
      return false;
    }

    function findFeatureControl(target) {
      if (!target || typeof target.closest !== 'function') return null;
      const inWorkspace = target.closest('.content, .kds-shell .station-tabs, .kds-shell .ticket-grid');
      if (!inWorkspace) return null;
      return target.closest('button, a, input, select, textarea, [data-route], [data-action], [role="button"], .station-tab, .pill');
    }

    function isFormField(ctrl) {
      return ctrl.tagName === 'INPUT' || ctrl.tagName === 'SELECT' || ctrl.tagName === 'TEXTAREA';
    }

    function guardEvent(e) {
      if (isAllowedChrome(e.target)) return;
      const ctrl = findFeatureControl(e.target);
      if (!ctrl) return;
      if (e.type === 'mousedown' && !isFormField(ctrl)) return;

      if (!isAuthenticated) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (typeof ctrl.blur === 'function') {
          try { ctrl.blur(); } catch (_) {}
        }
        if (!document.getElementById('billium-auth-modal')) {
          const shouldReclick = e.type === 'click' && !isFormField(ctrl);
          showAuthModal(function () {
            if (!document.contains(ctrl)) return;
            if (shouldReclick) {
              ctrl.click();
            } else if (typeof ctrl.focus === 'function') {
              try { ctrl.focus(); } catch (_) {}
            }
          });
        }
        return;
      }

      if (currentLicense && (currentLicense.expired || currentLicense.mode === 'expired')) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (typeof ctrl.blur === 'function') {
          try { ctrl.blur(); } catch (_) {}
        }
        showSubscriptionGate(currentLicense);
      }
    }

    document.addEventListener('mousedown', guardEvent, true);
    document.addEventListener('click', guardEvent, true);
    document.addEventListener('focusin', guardEvent, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'F9' || e.key === 'Enter') {
        guardEvent(e);
      }
    }, true);
  }

  initFeatureGate();

  function initCurrentPage() {
    if (isWelcomePage) {
      initWelcomePage();
    } else if (path.includes('/auth/') || path.includes('\\auth\\') || pageTitle.includes('Login')) {
      initAuthPage();
    } else if (!isAuthenticated) {
      return;
    } else if (isDashboardPage) {
      initDashboardPage();
    } else if (path.includes('03_pos_order_entry') || pageTitle.includes('POS Order Entry')) {
      initPosPage();
    } else if (path.includes('04_held_orders_recall') || pageTitle.includes('Held Orders')) {
      initHeldOrdersPage();
    } else if (path.includes('05_receipt_preview_print') || pageTitle.includes('Receipt')) {
      initReceiptPage();
    } else if (path.includes('06_menu_management') || pageTitle.includes('Menu')) {
      initMenuPage();
    } else if (path.includes('07_transaction_history') || pageTitle.includes('Transaction History')) {
      initHistoryPage();
    } else if (path.includes('08_sales_report_export') || pageTitle.includes('Sales Report')) {
      initReportPage();
    } else if (path.includes('09_settings_printer_backup') || pageTitle.includes('Settings')) {
      initSettingsPage();
    } else if (path.includes('10_help_about_diagnostics') || pageTitle.includes('Help')) {
      initHelpPage();
    } else if (path.includes('11_kds_kitchen_display') || pageTitle.includes('Kitchen Display')) {
      initKdsPage();
    }
  }

  function hydrateWorkspace() {
    if (!isAuthenticated) return;
    applyAuthenticatedChrome();
    initCurrentPage();
  }

  if (isAuthenticated) {
    hydrateWorkspace();
  } else {
    initCurrentPage();
  }

  // 01. Welcome Splash -> smooth fade-out -> 02_dashboard_overview
  function initWelcomePage() {
    if (isInIframe) return;
    const stage = document.getElementById('splash-stage');
    let redirected = false;

    function goDashboard() {
      if (redirected) return;
      redirected = true;
      if (stage) stage.classList.add('is-exiting');
      setTimeout(function () {
        navigateTo('dashboard');
      }, 420);
    }

    if (stage) {
      stage.dataset.billiumHandled = 'true';
      stage.addEventListener('click', function (e) {
        e.preventDefault();
        goDashboard();
      });
    }

    setTimeout(goDashboard, 2200);
  }

  // 02. Dashboard Overview
  function initDashboardPage() {
    if (!hasLiveBackend || !api.analytics) return;
    const row2Cards = document.querySelectorAll('.content > div:nth-child(2) > .card');
    const lookupCard = row2Cards.length >= 3 ? row2Cards[2] : null;
    const dateInput = lookupCard ? lookupCard.querySelector('input[type="date"]') : null;
    if (dateInput && dateInput.dataset.billiumInit !== '1') {
      dateInput.dataset.billiumInit = '1';
      dateInput.value = formatIsoToday();
    }

    function refreshDashboard(lookupDateStr) {
      api.analytics.dashboard(lookupDateStr).then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const d = res.data;
        const kpiCards = document.querySelectorAll('.content > div:first-child > .card');
        if (kpiCards.length >= 4) {
          const revEl = kpiCards[0].querySelector('.tabular');
          const revSub = kpiCards[0].querySelector('div:nth-child(3)');
          const billsEl = kpiCards[1].querySelector('.tabular');
          const billsSub = kpiCards[1].querySelector('div:nth-child(3)');
          const onlineEl = kpiCards[2].querySelector('div:nth-child(2)');
          const cashEl = kpiCards[2].querySelector('div:nth-child(3)');
          const kdsEl = kpiCards[3].querySelector('div:nth-child(2)');
          const heldEl = kpiCards[3].querySelector('div:nth-child(3)');
          if (revEl) revEl.textContent = formatRupees(d.todayRevenue);
          if (revSub) revSub.textContent = d.todayBills > 0 ? (d.todayBills + ' bill' + (d.todayBills === 1 ? '' : 's') + ' today') : 'No bills recorded yet';
          if (billsEl) billsEl.textContent = String(d.todayBills);
          if (billsSub) billsSub.textContent = 'Avg bill: ' + formatRupees(d.avgBill);
          if (onlineEl) onlineEl.innerHTML = formatRupees(d.onlineRevenue).replace('.00', '') + ' <span style="font-size:13px;font-weight:500;color:var(--text-muted);">Online</span>';
          const pct = d.todayRevenue > 0 ? Math.round((d.cashRevenue / d.todayRevenue) * 100) : 0;
          if (cashEl) cashEl.textContent = formatRupees(d.cashRevenue).replace('.00', '') + ' Cash • ' + pct + '%';
          if (kdsEl) kdsEl.innerHTML = String(d.activeKdsCount) + ' <span style="font-size:13px;font-weight:500;color:var(--text-muted);">KDS Tickets</span>';
          if (heldEl) heldEl.textContent = String(d.heldCount) + ' Held Orders waiting';
        }

        const tbody = document.querySelector('.content table tbody');
        if (tbody && Array.isArray(d.topSellers)) {
          if (d.topSellers.length > 0) {
            tbody.innerHTML = d.topSellers.map(function (item) {
              return '<tr><td><strong>' + escapeHtml(item.name) + '</strong> <span style="color:var(--text-muted);">(' + escapeHtml(item.variantName || 'Regular') + ')</span></td>' +
                '<td class="tabular" style="text-align:right;font-weight:700;">' + item.qty + '</td>' +
                '<td class="tabular" style="text-align:right;">' + formatRupees(item.revenue) + '</td></tr>';
            }).join('');
          } else {
            tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:20px;">No sales recorded yet.</td></tr>';
          }
        }

        const yestCard = row2Cards.length >= 2 ? row2Cards[1] : null;
        if (yestCard) {
          const yTabs = yestCard.querySelectorAll('.tabular');
          if (yTabs[0]) yTabs[0].textContent = formatRupees(d.yesterdayRevenue);
          if (yTabs[1]) yTabs[1].textContent = String(d.yesterdayBills || 0);
          const yNote = yestCard.querySelector('p');
          if (yNote) {
            yNote.textContent = (d.yesterdayBills > 0)
              ? "Yesterday's daily summary synced."
              : 'No previous day closing records yet.';
          }
        }

        if (lookupCard) {
          const lTabs = lookupCard.querySelectorAll('.tabular');
          if (lTabs[0]) lTabs[0].textContent = formatRupees(d.lookupRevenue);
          if (lTabs[1]) lTabs[1].textContent = String(d.lookupBills || 0);
        }
      }).catch(function () {});
    }

    if (dateInput && dateInput.dataset.billiumBound !== '1') {
      dateInput.dataset.billiumBound = '1';
      dateInput.addEventListener('change', function () {
        refreshDashboard(dateInput.value);
      });
    }

    refreshDashboard(dateInput ? dateInput.value : '');
  }

  // 03. POS Order Entry
  function initPosPage() {
    const cards = document.querySelectorAll('.content > div > .card');
    if (cards.length < 2) return;
    const leftCard = cards[0];
    const rightCard = cards[1];

    const searchInput = leftCard.querySelector('input[type="text"]');
    const pillsContainer = leftCard.children[1];
    const catalogScroll = leftCard.querySelector('div[style*="overflow-y:auto"]');
    const cartContainer = rightCard.querySelector('div[style*="overflow-y:auto"]');
    const customerInput = rightCard.querySelector('input:not([type="number"])');
    const discountInput = rightCard.querySelector('input[type="number"]');
    const paymentSelect = rightCard.querySelector('select');
    const footerTotals = rightCard.querySelectorAll('div[style*="border-top:2px"] span.tabular');

    let selectedCat = 'all';

    function applyCatalogFilter(activeCategory) {
      const q = (searchInput ? searchInput.value : '').trim().toLowerCase();
      const blocks = Array.from(catalogScroll ? catalogScroll.children : []);
      blocks.forEach(function (block) {
        if (!block.querySelector('tbody')) return;
        const headerSpan = block.firstElementChild ? block.firstElementChild.querySelector('span:first-child') : null;
        const headerText = (headerSpan ? headerSpan.textContent : '').trim().toLowerCase();
        const catMatch = !activeCategory || activeCategory === 'all' || headerText === activeCategory;
        const rows = Array.from(block.querySelectorAll('tbody tr'));
        let visibleRows = 0;
        rows.forEach(function (row) {
          const text = row.textContent.toLowerCase();
          const show = catMatch && (!q || text.includes(q));
          row.style.display = show ? '' : 'none';
          if (show) visibleRows++;
        });
        block.style.display = visibleRows > 0 ? '' : 'none';
      });
    }

    function bindFilterPills() {
      if (!pillsContainer) return;
      const pills = Array.from(pillsContainer.querySelectorAll('.pill'));
      pills.forEach(function (pill) {
        pill.style.cursor = 'pointer';
        pill.addEventListener('click', function () {
          pills.forEach(function (p) {
            p.classList.remove('pill-info');
            p.classList.add('pill-neutral');
          });
          pill.classList.remove('pill-neutral');
          pill.classList.add('pill-info');
          selectedCat = pill.dataset.category || 'all';
          applyCatalogFilter(selectedCat);
        });
      });
    }

    function recalcCart() {
      if (!cartContainer || footerTotals.length < 3) return;
      let subtotal = 0;
      const lines = Array.from(cartContainer.children);
      lines.forEach(function (line) {
        const priceEl = line.querySelector('div[style*="font-size:12px"]');
        const qtyEl = line.querySelector('strong.tabular');
        const lineTotalEls = line.querySelectorAll('strong.tabular');
        if (!priceEl || !qtyEl || lineTotalEls.length < 2) return;
        const unit = parseRupees(priceEl.textContent);
        const qty = parseInt(qtyEl.textContent, 10) || 0;
        const lineTotal = unit * qty;
        lineTotalEls[lineTotalEls.length - 1].textContent = formatRupees(lineTotal);
        subtotal += lineTotal;
      });
      const discPct = Math.min(100, Math.max(0, parseFloat(discountInput ? discountInput.value : 0) || 0));
      const discAmt = subtotal * (discPct / 100);
      const total = subtotal - discAmt;

      footerTotals[0].textContent = formatRupees(subtotal);
      const discLabel = footerTotals[1].previousElementSibling;
      if (discLabel) discLabel.textContent = 'Daily Discount (' + discPct + '%)';
      footerTotals[1].textContent = '-' + formatRupees(discAmt);
      footerTotals[2].textContent = formatRupees(total);
    }

    function wireCartLine(line) {
      const btns = line.querySelectorAll('button');
      const qtyEl = line.querySelector('strong.tabular');
      if (btns.length < 2 || !qtyEl) return;
      btns[0].addEventListener('click', function () {
        const next = (parseInt(qtyEl.textContent, 10) || 1) - 1;
        if (next <= 0) line.remove();
        else qtyEl.textContent = String(next);
        recalcCart();
      });
      btns[1].addEventListener('click', function () {
        const next = (parseInt(qtyEl.textContent, 10) || 0) + 1;
        qtyEl.textContent = String(next);
        recalcCart();
      });
    }

    function addCartLine(itemId, variantIndex, name, variant, price, addQty) {
      if (!cartContainer) return;
      const lineKey = name + ' (' + variant + ')';
      const existing = Array.from(cartContainer.children).find(function (line) {
        const titleDiv = line.querySelector('div > div:first-child');
        return titleDiv && titleDiv.textContent.replace(/\s+/g, ' ').trim() === lineKey;
      });
      if (existing) {
        const qEl = existing.querySelector('strong.tabular');
        qEl.textContent = String((parseInt(qEl.textContent, 10) || 0) + addQty);
      } else {
        const line = document.createElement('div');
        line.dataset.itemId = String(itemId || Date.now());
        line.dataset.variantIndex = String(variantIndex || 0);
        line.dataset.itemName = name;
        line.dataset.variantName = variant;
        line.dataset.unitPrice = String(price);
        line.style.cssText = 'background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;';
        line.innerHTML =
          '<div>' +
          '<div style="font-weight:600;">' + escapeHtml(name) + ' <span style="color:var(--text-muted);">(' + escapeHtml(variant) + ')</span></div>' +
          '<div class="tabular" style="font-size:12px;color:var(--text-sec);">' + formatRupees(price) + ' each</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
          '<button class="btn btn-sm btn-outline" style="width:30px;min-height:30px;padding:0;">-</button>' +
          '<strong class="tabular">' + addQty + '</strong>' +
          '<button class="btn btn-sm btn-outline" style="width:30px;min-height:30px;padding:0;">+</button>' +
          '<strong class="tabular" style="width:66px;text-align:right;">' + formatRupees(price * addQty) + '</strong>' +
          '</div>';
        wireCartLine(line);
        cartContainer.appendChild(line);
      }
      recalcCart();
    }

    function readCartPayload() {
      const items = Array.from(cartContainer ? cartContainer.children : []).map(function (line, idx) {
        const titleEl = line.querySelector('div > div:first-child');
        const variantSpan = titleEl ? titleEl.querySelector('span') : null;
        const rawTitle = titleEl ? titleEl.textContent : 'Item';
        const variantName = line.dataset.variantName || (variantSpan ? variantSpan.textContent.replace(/[()]/g, '').trim() : 'Regular');
        const name = line.dataset.itemName || rawTitle.replace(variantSpan ? variantSpan.textContent : '', '').trim();
        const priceEl = line.querySelector('div[style*="font-size:12px"]');
        const qtyEl = line.querySelector('strong.tabular');
        return {
          itemId: Number(line.dataset.itemId || (idx + 1)),
          variantIndex: Number(line.dataset.variantIndex || 0),
          name: name,
          variantName: variantName,
          unitPrice: Number(line.dataset.unitPrice || parseRupees(priceEl ? priceEl.textContent : 0)),
          quantity: parseInt(qtyEl ? qtyEl.textContent : '1', 10) || 1
        };
      });
      return {
        customerName: customerInput ? customerInput.value.trim() : 'Counter',
        discountPercent: Number(discountInput ? discountInput.value : 0) || 0,
        paymentType: paymentSelect ? paymentSelect.value : 'Cash',
        items: items
      };
    }

    function bindMenuRows() {
      leftCard.querySelectorAll('tbody tr').forEach(function (row) {
        const btns = row.querySelectorAll('button');
        const qtySpan = row.querySelector('span.tabular');
        if (btns.length < 3 || !qtySpan) return;
        btns[0].addEventListener('click', function () {
          qtySpan.textContent = String(Math.max(1, (parseInt(qtySpan.textContent, 10) || 1) - 1));
        });
        btns[1].addEventListener('click', function () {
          qtySpan.textContent = String((parseInt(qtySpan.textContent, 10) || 1) + 1);
        });
        btns[2].addEventListener('click', function () {
          const nameEl = row.querySelector('td:nth-child(2) strong');
          const name = nameEl ? nameEl.textContent.trim() : 'Item';
          const select = row.querySelector('select');
          let variant = 'Regular';
          let price = 0;
          let variantIndex = 0;
          if (select) {
            variantIndex = select.selectedIndex;
            const opt = select.options[select.selectedIndex].textContent;
            const parts = opt.split('-');
            variant = (parts[0] || 'Regular').trim();
            price = parseRupees(parts[1] || opt);
          } else {
            const priceCell = row.querySelector('td:nth-child(3)');
            price = parseRupees(priceCell ? priceCell.textContent : '0');
          }
          const addQty = parseInt(qtySpan.textContent, 10) || 1;
          addCartLine(row.dataset.itemId, variantIndex, name, variant, price, addQty);
          showToast('Added ' + addQty + 'x ' + name + ' (' + variant + ')');
        });
      });
    }

    // Clear pre-signup dummy cart & order fields for authenticated workspace
    if (rightCard.dataset.billiumCartInit !== '1') {
      rightCard.dataset.billiumCartInit = '1';
      if (cartContainer) cartContainer.innerHTML = '';
      if (customerInput) {
        customerInput.value = '';
        customerInput.placeholder = 'Walk-in / Table #';
      }
      if (discountInput) discountInput.value = '0';
      if (paymentSelect) paymentSelect.selectedIndex = 0;
      recalcCart();
    }

    if (leftCard.dataset.billiumPosBound !== '1') {
      leftCard.dataset.billiumPosBound = '1';
      const allCatBtn = leftCard.querySelector('button.btn-outline');
      if (allCatBtn) {
        allCatBtn.addEventListener('click', function () {
          selectedCat = 'all';
          if (searchInput) searchInput.value = '';
          if (pillsContainer) {
            Array.from(pillsContainer.querySelectorAll('.pill')).forEach(function (p, idx) {
              p.classList.toggle('pill-info', idx === 0);
              p.classList.toggle('pill-neutral', idx !== 0);
            });
          }
          applyCatalogFilter('all');
        });
      }
      if (searchInput) {
        searchInput.addEventListener('input', function () {
          applyCatalogFilter(selectedCat);
        });
      }
    }

    if (rightCard.dataset.billiumPosBound !== '1') {
      rightCard.dataset.billiumPosBound = '1';
      if (discountInput) discountInput.addEventListener('input', recalcCart);

      const clearBtn = rightCard.querySelector('button.btn-danger');
      if (clearBtn && cartContainer) {
        clearBtn.addEventListener('click', function () {
          cartContainer.innerHTML = '';
          recalcCart();
          showToast('Order cart cleared');
        });
      }

      const holdBtn = rightCard.querySelector('button.btn-soft[data-route="held-orders"]');
      if (holdBtn && !isInIframe) {
        holdBtn.dataset.billiumHandled = 'true';
        holdBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const payload = readCartPayload();
          if (payload.items.length === 0) {
            showToast('Cart is empty');
            return;
          }
          withAuthGate(function () {
            if (!hasLiveBackend || !api.order) {
              navigateTo('held-orders');
              return;
            }
            return api.order.hold(payload).then(function (res) {
              if (res && res.ok) navigateTo('held-orders');
              return res;
            });
          });
        });
      }

      const sendKdsBtn = rightCard.querySelector('button[data-route="kds"]');
      if (sendKdsBtn && !isInIframe) {
        sendKdsBtn.dataset.billiumHandled = 'true';
        sendKdsBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const payload = readCartPayload();
          if (payload.items.length === 0) {
            showToast('Add at least one item before sending to kitchen');
            return;
          }
          withAuthGate(function () {
            if (!hasLiveBackend || !api.kds) {
              navigateTo('kds');
              return;
            }
            return api.kds.sendOrder({
              receiptNumber: 'NEW',
              customerName: payload.customerName || 'Counter',
              stationId: 'kitchen',
              items: payload.items.map(function (it) {
                return { name: it.quantity + 'x ' + it.name + ' (' + it.variantName + ')' };
              })
            }).then(function (res) {
              if (res && res.ok) navigateTo('kds');
              return res;
            });
          });
        });
      }

      const checkoutBtn = rightCard.querySelector('button[data-route="receipt"]');
      if (checkoutBtn && !isInIframe) {
        checkoutBtn.dataset.billiumHandled = 'true';
        checkoutBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const payload = readCartPayload();
          if (payload.items.length === 0) {
            showToast('Add at least one item before checkout');
            return;
          }
          withAuthGate(function () {
            if (!hasLiveBackend || !api.order) {
              navigateTo('receipt');
              return;
            }
            return api.order.checkout(payload).then(function (res) {
              if (res && res.ok && res.data) {
                navigateTo('receipt', '?txId=' + encodeURIComponent(res.data.id));
              } else if (res && res.error && res.error.code !== 'AUTH_REQUIRED' && res.error.code !== 'TRIAL_EXPIRED') {
                showToast(res.error.message || 'Checkout failed');
              }
              return res;
            });
          });
        });
      }
    }

    // Load live menu, held count, next receipt number, and optional recalled held order
    if (hasLiveBackend && api.menu) {
      api.menu.list().then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data) || !catalogScroll) return;
        const grouped = new Map();
        const sorted = res.data.slice().sort(function (a, b) {
          return Number(a.displayOrder || 0) - Number(b.displayOrder || 0);
        });
        sorted.forEach(function (item) {
          const cat = item.category || 'General';
          if (!grouped.has(cat)) grouped.set(cat, []);
          grouped.get(cat).push(item);
        });

        if (pillsContainer) {
          const catPills = Array.from(grouped.entries()).map(function (entry) {
            return '<span class="pill pill-neutral" data-category="' + escapeHtml(entry[0].toLowerCase()) + '">' +
              escapeHtml(entry[0]) + ' (' + entry[1].length + ')</span>';
          }).join('');
          pillsContainer.innerHTML =
            '<span class="pill pill-info" data-category="all">All (' + sorted.length + ')</span>' + catPills;
          selectedCat = 'all';
          bindFilterPills();
        }

        if (sorted.length === 0) {
          catalogScroll.innerHTML =
            '<div style="padding:32px 20px;text-align:center;color:var(--text-muted);border:1px dashed var(--border-strong);border-radius:10px;">' +
            '<div style="font-weight:700;color:var(--text);margin-bottom:6px;">No menu items yet</div>' +
            '<div style="font-size:13px;margin-bottom:14px;">Add items in Menu Management to start billing.</div>' +
            '<button type="button" class="btn btn-sm btn-primary" data-route="menu">+ Add Menu Items</button></div>';
          return;
        }

        catalogScroll.innerHTML = Array.from(grouped.entries()).map(function (entry) {
          const cat = entry[0];
          const items = entry[1];
          const rowsHtml = items.map(function (item, idx) {
            const variants = item.variants || [{ name: 'Regular', price: 0 }];
            const variantCell = variants.length > 1
              ? '<select class="select" style="height:36px;">' + variants.map(function (v) {
                  return '<option>' + escapeHtml(v.name) + ' - ' + formatRupees(v.price) + '</option>';
                }).join('') + '</select>'
              : '<span class="tabular" style="font-weight:600;">' + formatRupees(variants[0].price) + '</span>';
            return '<tr data-item-id="' + item.id + '">' +
              '<td class="mono" style="width:52px;color:var(--primary);font-weight:700;">#' + item.displayOrder + '</td>' +
              '<td><strong>' + escapeHtml(item.name) + '</strong></td>' +
              '<td style="width:170px;">' + variantCell + '</td>' +
              '<td style="width:128px;"><div style="display:flex;align-items:center;gap:6px;"><button class="btn btn-sm btn-outline" style="width:34px;padding:0;">-</button><span class="tabular" style="width:22px;text-align:center;font-weight:700;">1</span><button class="btn btn-sm btn-outline" style="width:34px;padding:0;">+</button></div></td>' +
              '<td style="width:86px;text-align:right;"><button class="btn btn-sm ' + (idx === 0 ? 'btn-primary' : 'btn-soft') + '">Add</button></td>' +
              '</tr>';
          }).join('');

          return '<div style="border:1px solid var(--border);border-radius:10px;overflow:hidden;">' +
            '<div style="background:var(--surface-subtle);padding:10px 14px;font-weight:700;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;">' +
            '<span>' + escapeHtml(cat) + '</span><span style="font-size:12px;color:var(--text-muted);">' + items.length + ' items</span></div>' +
            '<table class="table"><tbody>' + rowsHtml + '</tbody></table></div>';
        }).join('');
        bindMenuRows();
      }).catch(function () {});
    }

    if (hasLiveBackend && api.analytics) {
      api.analytics.dashboard().then(function (res) {
        const orderBadge = rightCard.querySelector('h3 span.mono');
        if (orderBadge && res && res.ok && res.data && res.data.nextReceiptNumber) {
          orderBadge.textContent = '#' + res.data.nextReceiptNumber;
        }
      }).catch(function () {});
    }

    if (hasLiveBackend && api.order) {
      const heldCounterBtn = rightCard.querySelector('button.btn-success[data-route="held-orders"]');
      api.order.listHeld().then(function (res) {
        if (heldCounterBtn && res && res.ok && Array.isArray(res.data)) {
          heldCounterBtn.textContent = 'Held (' + res.data.length + ')';
        }
      }).catch(function () {});

      const params = new URLSearchParams(window.location.search || '');
      const recallId = params.get('recall');
      if (recallId && cartContainer && rightCard.dataset.billiumRecalled !== recallId) {
        rightCard.dataset.billiumRecalled = recallId;
        withAuthGate(function () {
          return api.order.recallHeld(recallId).then(function (res) {
            if (!res || !res.ok || !res.data) return res;
            const order = res.data;
            cartContainer.innerHTML = '';
            if (customerInput) customerInput.value = order.customerName || '';
            if (discountInput) discountInput.value = String(order.discountPercent || 0);
            if (paymentSelect && order.paymentType) paymentSelect.value = order.paymentType;
            (order.items || []).forEach(function (it) {
              addCartLine(it.itemId, it.variantIndex, it.name, it.variantName, it.unitPrice, it.quantity);
            });
            showToast('Recalled order for ' + (order.customerName || 'customer'));
            return res;
          });
        });
      }
    }
  }

  // 04. Held Orders
  function initHeldOrdersPage() {
    const heading = document.querySelector('.card h2');
    const grid = document.querySelector('.card > div[style*="grid-template-columns:1fr 1fr"]');

    function bindStaticDiscard() {
      document.querySelectorAll('button').forEach(function (btn) {
        if (btn.textContent.trim() === 'Discard') {
          btn.addEventListener('click', function () {
            withAuthGate(function () {
              const orderCard = btn.closest('div[style*="border:1.5px"]');
              if (orderCard) orderCard.remove();
              if (heading) {
                heading.textContent = 'Parked / Held Orders (' + document.querySelectorAll('div[style*="border:1.5px"]').length + ')';
              }
              showToast('Held order discarded');
            });
          });
        } else if (btn.textContent.trim() === 'Recall Order' && !isInIframe) {
          btn.dataset.billiumHandled = 'true';
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            withAuthGate(function () { navigateTo('pos'); });
          });
        }
      });
    }

    if (!hasLiveBackend || !api.order || !grid) {
      bindStaticDiscard();
      return;
    }

    api.order.listHeld().then(function (res) {
      if (!res || !res.ok || !Array.isArray(res.data)) return bindStaticDiscard();
      const orders = res.data;
      if (heading) heading.textContent = 'Parked / Held Orders (' + orders.length + ')';
      if (orders.length === 0) {
        grid.innerHTML = '<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--text-sec);">No held orders in queue.</div>';
        return;
      }
      grid.innerHTML = orders.map(function (o) {
        const itemsHtml = (o.items || []).map(function (it) {
          return '• ' + it.quantity + 'x ' + escapeHtml(it.name) + ' (' + escapeHtml(it.variantName || 'Regular') + ') — ' + formatRupees(it.unitPrice * it.quantity);
        }).join('<br>');
        return '<div data-held-id="' + o.id + '" style="border:1.5px solid var(--border);border-radius:12px;padding:18px;background:var(--surface-subtle);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<span class="pill pill-info">' + escapeHtml(o.label || 'Parked Order') + '</span>' +
          '<span class="tabular" style="font-size:12px;color:var(--text-muted);">Held at ' + escapeHtml(o.heldAt || '') + '</span></div>' +
          '<div style="font-size:16px;font-weight:700;margin-bottom:6px;">Customer: ' + escapeHtml(o.customerName || 'Walk-in') + '</div>' +
          '<div style="font-size:13px;color:var(--text-sec);margin-bottom:12px;">' + itemsHtml + '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border);padding-top:12px;">' +
          '<div><div style="font-size:11.5px;color:var(--text-muted);">Payment: ' + escapeHtml(o.paymentType || 'Cash') + ' • Discount: ' + (o.discountPercent || 0) + '%</div>' +
          '<div class="tabular" style="font-size:20px;font-weight:800;">' + formatRupees(o.total) + '</div></div>' +
          '<div style="display:flex;gap:8px;">' +
          '<button class="btn btn-sm btn-outline js-discard-held" style="color:var(--danger);border-color:#fecaca;">Discard</button>' +
          '<button class="btn btn-sm btn-success js-recall-held">Recall Order</button></div></div></div>';
      }).join('');

      grid.querySelectorAll('.js-discard-held').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const card = btn.closest('[data-held-id]');
          const id = card ? card.dataset.heldId : '';
          withAuthGate(function () {
            return api.order.deleteHeld(id).then(function (res) {
              if (res && res.ok) {
                if (card) card.remove();
                if (heading) {
                  heading.textContent = 'Parked / Held Orders (' + grid.querySelectorAll('[data-held-id]').length + ')';
                }
                showToast('Held order discarded');
              }
              return res;
            });
          });
        });
      });

      grid.querySelectorAll('.js-recall-held').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const card = btn.closest('[data-held-id]');
          const id = card ? card.dataset.heldId : '';
          withAuthGate(function () {
            navigateTo('pos', '?recall=' + encodeURIComponent(id));
          });
        });
      });
    }).catch(bindStaticDiscard);
  }

  // 05. Receipt Preview & Print
  function initReceiptPage() {
    const params = new URLSearchParams(window.location.search || '');
    const txId = params.get('txId');
    const mono = document.querySelector('.card .mono');

    if (hasLiveBackend && api.transactions && mono) {
      Promise.all([api.transactions.getById(txId), api.settings.get()]).then(function (results) {
        const txRes = results[0];
        const setRes = results[1];
        if (!txRes || !txRes.ok) return;
        const tx = txRes.data;
        if (!tx) {
          mono.innerHTML =
            '<div style="text-align:center;padding:36px 16px;color:var(--text-sec);font-family:Inter,\'Segoe UI\',system-ui,sans-serif;">' +
            '<div style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:6px;">No Receipt Yet</div>' +
            '<div style="font-size:13px;">Complete a checkout in POS Billing to generate and print your first receipt.</div>' +
            '</div>';
          return;
        }
        const st = (setRes && setRes.ok && setRes.data) ? setRes.data : {};
        const shopTitle = (st.shopName && String(st.shopName).trim()) || 'MY STORE';
        const addrLine = st.shopAddress ? '<div style="font-size:12px;color:#475569;">' + escapeHtml(st.shopAddress) + '</div>' : '';
        const contactParts = [];
        if (st.shopContact) contactParts.push('Ph: ' + escapeHtml(st.shopContact));
        if (st.gstNumber) contactParts.push('GSTIN: ' + escapeHtml(st.gstNumber));
        const contactLine = contactParts.length
          ? '<div style="font-size:12px;color:#475569;">' + contactParts.join(' • ') + '</div>'
          : '';
        const itemsRows = (tx.items || []).map(function (it) {
          const label = it.name + (it.variantName && it.variantName !== 'Regular' ? ' (' + it.variantName + ')' : '');
          return '<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>' + escapeHtml(label) + '</span><span>' + it.quantity + ' &nbsp;&nbsp;&nbsp; ' + formatRupees(it.unitPrice * it.quantity) + '</span></div>';
        }).join('');

        mono.innerHTML =
          '<div style="text-align:center;margin-bottom:12px;">' +
          '<div style="font-size:18px;font-weight:800;">' + escapeHtml(shopTitle.toUpperCase()) + '</div>' +
          addrLine +
          contactLine + '</div>' +
          '<div style="border-top:1px dashed #64748b;border-bottom:1px dashed #64748b;padding:8px 0;margin-bottom:10px;font-size:12.5px;">' +
          '<div style="display:flex;justify-content:space-between;"><span>Receipt #:</span><strong>' + tx.receiptNumber + '</strong></div>' +
          '<div style="display:flex;justify-content:space-between;"><span>Date:</span><span>' + escapeHtml(tx.date || '') + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;"><span>Time:</span><span>' + escapeHtml(tx.time || '') + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;"><span>Customer:</span><span>' + escapeHtml(tx.customerName || 'Counter') + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;"><span>Payment:</span><span>' + escapeHtml(tx.paymentType || 'Cash') + '</span></div></div>' +
          '<div style="display:flex;justify-content:space-between;font-weight:700;border-bottom:1px solid #0f172a;padding-bottom:4px;margin-bottom:6px;"><span>Item</span><span>Qty &nbsp;&nbsp; Amount</span></div>' +
          itemsRows +
          '<div style="border-top:1px dashed #64748b;padding-top:8px;margin-top:8px;">' +
          '<div style="display:flex;justify-content:space-between;"><span>Subtotal:</span><span>' + formatRupees(tx.subtotal) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;"><span>Discount (' + (tx.discountPercent || 0) + '%):</span><span>-' + formatRupees(tx.discountAmount || 0) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:16px;font-weight:800;margin-top:6px;"><span>TOTAL:</span><span>' + formatRupees(tx.total) + '</span></div></div>' +
          '<div style="text-align:center;margin-top:14px;font-size:11.5px;color:#475569;border-top:1px dashed #64748b;padding-top:10px;">Thank you for your visit!<br>Powered by Billium</div>';
      }).catch(function () {});
    }

    if (document.body.dataset.billiumReceiptBound === '1') return;
    document.body.dataset.billiumReceiptBound = '1';

    const printBtn = Array.from(document.querySelectorAll('button')).find(
      function (b) { return b.textContent.includes('Print Receipt'); }
    );
    const drawerBtn = Array.from(document.querySelectorAll('button')).find(
      function (b) { return b.textContent.includes('Kick Cash Drawer'); }
    );
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        withAuthGate(function () {
          if (hasLiveBackend && api.printer) {
            return api.printer.printReceipt(txId || 1).then(function (res) {
              if (res && res.ok) {
                showToast('Sending receipt to printer…');
                if (!isInIframe) window.print();
              }
              return res;
            });
          }
          showToast('Sending receipt to printer…');
          if (!isInIframe) window.print();
        });
      });
    }
    if (drawerBtn) {
      drawerBtn.addEventListener('click', function () {
        withAuthGate(function () {
          if (hasLiveBackend && api.printer) {
            return api.printer.openCashDrawer().then(function (res) {
              if (res && res.ok) showToast('Cash drawer pulse sent');
              return res;
            });
          }
          showToast('Cash drawer pulse sent');
        });
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'F9') {
        e.preventDefault();
        if (printBtn) printBtn.click();
      }
    });
  }

  // 06. Menu Management
  function initMenuPage() {
    const cards = document.querySelectorAll('.content > div > .card');
    if (cards.length < 2) return;
    const listCard = cards[0];
    const editor = cards[1];
    const editorHeading = editor.querySelector('h3');
    const nameInput = editor.querySelector(':scope > div:nth-of-type(1) input:not([type="number"])');
    const indexInput = editor.querySelector(':scope > div:nth-of-type(1) input[type="number"]');
    const catInput = editor.querySelector(':scope > div:nth-of-type(2) input');
    const stationSelect = editor.querySelector(':scope > div:nth-of-type(2) select');
    const addVariantBtn = Array.from(editor.querySelectorAll('button')).find(function (b) {
      return b.textContent.includes('Add Another Variant');
    });

    // Build a clean dedicated container for variant rows right before "+ Add Another Variant"
    let variantsListEl = document.getElementById('menu-variants-list');
    if (!variantsListEl) {
      variantsListEl = document.createElement('div');
      variantsListEl.id = 'menu-variants-list';
      const existingVariantRows = Array.from(editor.querySelectorAll('div[style*="grid-template-columns:1.4fr 1fr auto"]'));
      if (addVariantBtn && addVariantBtn.parentNode === editor) {
        editor.insertBefore(variantsListEl, addVariantBtn);
      }
      existingVariantRows.forEach(function (r) { r.remove(); });
    }

    let editingId = null;
    let menuItems = [];

    function parseStaticMenu() {
      const parsed = [];
      const catBlocks = Array.from(listCard.children).slice(1);
      catBlocks.forEach(function (block) {
        const catTitle = block.firstElementChild ? block.firstElementChild.textContent.trim() : 'General';
        const rows = Array.from(block.children).slice(1);
        rows.forEach(function (row, idx) {
          const strongs = row.querySelectorAll('strong');
          const orderNum = parseInt((strongs[0] ? strongs[0].textContent : '1').replace('#', ''), 10) || (idx + 1);
          const itemName = strongs[1] ? strongs[1].textContent.trim() : 'Item';
          const pillEl = row.querySelector('.pill');
          const stationRaw = pillEl ? pillEl.textContent.replace(/kds/i, '').trim().toLowerCase() : 'kitchen';
          const vText = row.querySelector('div[style*="font-size:12.5px"]') ? row.querySelector('div[style*="font-size:12.5px"]').textContent : '';
          const variants = vText.split(',').map(function (part) {
            const m = part.trim().match(/^(.+?)\s*\(₹\s*([\d.]+)\)$/);
            if (m) return { name: m[1].trim(), price: parseFloat(m[2]) };
            return null;
          }).filter(Boolean);
          parsed.push({
            id: Number(row.dataset.menuId) || orderNum,
            displayOrder: orderNum,
            name: itemName,
            category: catTitle,
            kdsStationId: stationRaw.includes('beverage') ? 'beverages' : stationRaw.includes('grill') ? 'grill' : 'kitchen',
            variants: variants.length ? variants : [{ name: 'Regular', price: 30 }]
          });
        });
      });
      return parsed;
    }

    function setStationValue(stationId) {
      if (!stationSelect) return;
      const val = String(stationId || 'kitchen').toLowerCase();
      Array.from(stationSelect.options).forEach(function (opt, idx) {
        const t = opt.textContent.toLowerCase();
        if ((val.includes('bev') && t.includes('bev')) ||
            (val.includes('grill') && t.includes('grill')) ||
            (val.includes('kitchen') && t.includes('kitchen'))) {
          stationSelect.selectedIndex = idx;
        }
      });
    }

    function renderVariantRows(variants) {
      const list = Array.isArray(variants) && variants.length > 0 ? variants : [{ name: 'Regular', price: '' }];
      variantsListEl.innerHTML = '';
      list.forEach(function (v, idx) {
        const row = document.createElement('div');
        row.style.cssText = 'display:grid;grid-template-columns:1.4fr 1fr auto;gap:8px;margin-bottom:' + (idx === list.length - 1 ? '12px;' : '8px;');
        row.innerHTML =
          '<input class="input js-v-name" placeholder="Variant (e.g. Regular)" value="' + escapeHtml(v.name || '') + '">' +
          '<input class="input tabular js-v-price" type="number" min="1" step="0.01" placeholder="Price (₹)" value="' + (v.price !== '' && v.price != null ? Number(v.price).toFixed(2) : '') + '">' +
          '<button type="button" class="btn btn-outline js-v-remove" title="Remove variant" style="color:var(--danger);padding:0 12px;">&times;</button>';
        row.querySelector('.js-v-remove').addEventListener('click', function () {
          if (variantsListEl.children.length <= 1) {
            showToast('At least 1 pricing variant is required');
            return;
          }
          row.remove();
        });
        variantsListEl.appendChild(row);
      });
    }

    function loadItemIntoEditor(item) {
      if (!item) return;
      editingId = item.id;
      if (editorHeading) editorHeading.textContent = 'Edit Item (#' + item.displayOrder + ')';
      if (nameInput) nameInput.value = item.name || '';
      if (indexInput) indexInput.value = String(item.displayOrder || '');
      if (catInput) catInput.value = item.category || '';
      setStationValue(item.kdsStationId);
      renderVariantRows(item.variants);
    }

    function openNewItemEditor(shouldFocus) {
      editingId = null;
      const maxOrder = menuItems.reduce(function (m, it) { return Math.max(m, Number(it.displayOrder) || 0); }, 0);
      if (editorHeading) editorHeading.textContent = 'New Menu Item';
      if (nameInput) {
        nameInput.value = '';
        nameInput.placeholder = 'e.g. Iced Latte';
        if (shouldFocus !== false) nameInput.focus();
      }
      if (indexInput) indexInput.value = String(maxOrder + 1);
      if (catInput) {
        catInput.value = '';
        catInput.placeholder = 'e.g. Beverages';
      }
      setStationValue('beverages');
      renderVariantRows([{ name: 'Regular', price: '' }]);
    }

    function renderMenuList() {
      const headerRow = listCard.firstElementChild;
      const grouped = new Map();
      const sorted = [...menuItems].sort(function (a, b) { return a.displayOrder - b.displayOrder; });
      sorted.forEach(function (item) {
        const cat = item.category || 'General';
        if (!grouped.has(cat)) grouped.set(cat, []);
        grouped.get(cat).push(item);
      });

      const blocksHtml = Array.from(grouped.entries()).map(function (entry) {
        const cat = entry[0];
        const items = entry[1];
        const rowsHtml = items.map(function (it, i) {
          const vDesc = (it.variants || []).map(function (v) { return v.name + ' (' + formatRupees(v.price) + ')'; }).join(', ');
          const borderStyle = i < items.length - 1 ? 'border-bottom:1px solid var(--border);' : '';
          const stationLabel = it.kdsStationId === 'beverages' ? 'Beverages KDS' : it.kdsStationId === 'grill' ? 'Grill KDS' : 'Kitchen KDS';
          const pillCls = it.kdsStationId === 'beverages' ? 'pill-info' : 'pill-demo';
          return '<div data-menu-id="' + it.id + '" style="padding:12px 14px;' + borderStyle + 'display:flex;justify-content:space-between;align-items:center;">' +
            '<div><div><strong class="mono" style="color:var(--primary);">#' + it.displayOrder + '</strong> &nbsp;<strong>' + escapeHtml(it.name) + '</strong> ' +
            '<span class="pill ' + pillCls + '" style="padding:2px 8px;font-size:11px;">' + escapeHtml(stationLabel) + '</span></div>' +
            '<div style="font-size:12.5px;color:var(--text-sec);margin-top:2px;">' + escapeHtml(vDesc) + '</div></div>' +
            '<div style="display:flex;gap:6px;"><button class="btn btn-sm btn-outline js-menu-edit">Edit</button><button class="btn btn-sm btn-outline js-menu-del" style="color:var(--danger);">Delete</button></div></div>';
        }).join('');
        return '<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:10px;overflow:hidden;">' +
          '<div style="background:var(--surface-subtle);padding:10px 14px;font-weight:700;border-bottom:1px solid var(--border);">' + escapeHtml(cat) + '</div>' +
          rowsHtml + '</div>';
      }).join('');

      listCard.innerHTML = '';
      if (headerRow) listCard.appendChild(headerRow);
      listCard.insertAdjacentHTML('beforeend', blocksHtml || '<div style="padding:20px;color:var(--text-muted);">No menu items yet. Click + Add New Item to create one.</div>');

      listCard.querySelectorAll('.js-menu-edit').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const row = btn.closest('[data-menu-id]');
          const id = row ? Number(row.dataset.menuId) : null;
          const found = menuItems.find(function (m) { return Number(m.id) === id; });
          if (found) {
            loadItemIntoEditor(found);
            showToast('Loaded ' + found.name + ' into editor');
          }
        });
      });

      listCard.querySelectorAll('.js-menu-del').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const row = btn.closest('[data-menu-id]');
          const id = row ? Number(row.dataset.menuId) : null;
          withAuthGate(function () {
            const removeLocal = function () {
              menuItems = menuItems.filter(function (m) { return Number(m.id) !== id; });
              renderMenuList();
              showToast('Menu item deleted');
            };
            if (hasLiveBackend && api.menu && id) {
              return api.menu.delete(id).then(function (res) {
                if (res && res.ok) {
                  removeLocal();
                  if (Number(editingId) === Number(id)) {
                    if (menuItems.length > 0) loadItemIntoEditor(menuItems[0]);
                    else openNewItemEditor(false);
                  }
                }
                return res;
              });
            }
            removeLocal();
          });
        });
      });
    }

    if (listCard.dataset.billiumMenuBound !== '1') {
      listCard.dataset.billiumMenuBound = '1';
      const addNewBtn = Array.from(listCard.querySelectorAll('button')).find(function (b) {
        return b.textContent.includes('Add New Item');
      });
      if (addNewBtn) {
        addNewBtn.addEventListener('click', function () {
          openNewItemEditor(true);
          showToast('Ready to add a new menu item');
        });
      }

      if (addVariantBtn) {
        addVariantBtn.addEventListener('click', function () {
          const current = Array.from(variantsListEl.children).map(function (r) {
            return {
              name: r.querySelector('.js-v-name').value,
              price: r.querySelector('.js-v-price').value
            };
          });
          current.push({ name: '', price: '' });
          renderVariantRows(current);
          const lastInput = variantsListEl.lastElementChild && variantsListEl.lastElementChild.querySelector('.js-v-name');
          if (lastInput) lastInput.focus();
        });
      }

      editor.querySelectorAll('button').forEach(function (btn) {
        const txt = btn.textContent.trim();
        if (txt === 'Save Menu Item') {
          btn.addEventListener('click', function () {
            const name = nameInput ? nameInput.value.trim() : '';
            const displayOrder = indexInput ? parseInt(indexInput.value, 10) : 0;
            const category = (catInput ? catInput.value.trim() : '') || 'General';
            const stationText = stationSelect ? stationSelect.value.toLowerCase() : 'kitchen';
            const kdsStationId = stationText.includes('bev') ? 'beverages' : stationText.includes('grill') ? 'grill' : 'kitchen';

            const variants = Array.from(variantsListEl.children).map(function (r) {
              return {
                name: (r.querySelector('.js-v-name').value || '').trim() || 'Regular',
                price: parseFloat(r.querySelector('.js-v-price').value)
              };
            });

            if (!name) {
              showToast('Item name is required');
              if (nameInput) nameInput.focus();
              return;
            }
            if (!Number.isInteger(displayOrder) || displayOrder < 1) {
              showToast('Item index (#) must be a positive integer');
              if (indexInput) indexInput.focus();
              return;
            }
            if (variants.length === 0 || variants.some(function (v) { return Number.isNaN(v.price) || v.price <= 0; })) {
              showToast('Every variant price must be greater than 0');
              return;
            }

            const dup = menuItems.find(function (m) {
              return Number(m.displayOrder) === displayOrder && Number(m.id) !== Number(editingId);
            });
            if (dup) {
              showToast('Item index #' + displayOrder + ' is already used by ' + dup.name);
              if (indexInput) indexInput.focus();
              return;
            }

            const payload = {
              id: editingId,
              name: name,
              displayOrder: displayOrder,
              category: category,
              kdsStationId: kdsStationId,
              variants: variants
            };

            withAuthGate(function () {
              const applyLocalSave = function (savedItem) {
                if (editingId != null) {
                  const idx = menuItems.findIndex(function (m) { return Number(m.id) === Number(editingId); });
                  if (idx !== -1) menuItems[idx] = savedItem;
                  else menuItems.push(savedItem);
                } else {
                  menuItems.push(savedItem);
                }
                renderMenuList();
                loadItemIntoEditor(savedItem);
              };

              if (hasLiveBackend && api.menu) {
                return api.menu.save(payload).then(function (res) {
                  if (res && res.ok && res.data) {
                    applyLocalSave(res.data);
                    showToast('Menu item saved');
                  } else if (res && res.error && res.error.code !== 'AUTH_REQUIRED' && res.error.code !== 'TRIAL_EXPIRED') {
                    showToast(res.error.message || 'Validation error');
                  }
                  return res;
                });
              }

              const localSaved = { ...payload, id: editingId || Date.now() };
              applyLocalSave(localSaved);
              showToast('Menu item saved');
            });
          });
        } else if (txt === 'Cancel') {
          btn.addEventListener('click', function () {
            if (editingId != null) {
              const current = menuItems.find(function (m) { return Number(m.id) === Number(editingId); });
              if (current) loadItemIntoEditor(current);
            } else if (menuItems.length > 0) {
              loadItemIntoEditor(menuItems[0]);
            } else {
              openNewItemEditor(false);
            }
            showToast('Edit cancelled');
          });
        }
      });
    }

    // Load menu strictly from authenticated workspace (never keep pre-signup dummy items)
    menuItems = [];
    if (hasLiveBackend && api.menu) {
      api.menu.list().then(function (res) {
        menuItems = (res && res.ok && Array.isArray(res.data)) ? res.data : [];
        renderMenuList();
        if (menuItems.length > 0) loadItemIntoEditor(menuItems[0]);
        else openNewItemEditor(false);
      }).catch(function () {
        renderMenuList();
        openNewItemEditor(false);
      });
    } else {
      renderMenuList();
      openNewItemEditor(false);
    }
  }

  // 07. Transaction History
  function initHistoryPage() {
    const dateInput = document.querySelector('.content input[type="date"]');
    const searchInput = document.querySelector('.content input[type="text"]');
    const paySelect = document.querySelector('.content select');
    const tbody = document.querySelector('.content tbody');
    const card = document.querySelector('.content .card');

    if (dateInput && dateInput.dataset.billiumInit !== '1') {
      dateInput.dataset.billiumInit = '1';
      dateInput.value = '';
    }

    function updateHistoryPagination(count) {
      const footer = card ? card.querySelector(':scope > div:last-child') : null;
      if (!footer) return;
      const summarySpan = footer.querySelector('span:first-child');
      const pageSpan = footer.querySelector('span.tabular');
      if (summarySpan) {
        summarySpan.textContent = count > 0
          ? ('Showing 1–' + count + ' of ' + count + ' matching receipt' + (count === 1 ? '' : 's'))
          : 'Showing 0 of 0 matching receipts';
      }
      if (pageSpan) pageSpan.textContent = 'Page 1 of 1';
    }

    function bindRowButtons() {
      document.querySelectorAll('.content tbody button.js-del-tx').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const tr = btn.closest('tr');
          const id = tr && tr.dataset.txId ? Number(tr.dataset.txId) : null;
          withAuthGate(function () {
            if (hasLiveBackend && api.transactions && id) {
              return api.transactions.delete(id).then(function (res) {
                if (res && res.ok) {
                  loadTransactions();
                  showToast('Receipt deleted');
                }
                return res;
              });
            }
          });
        });
      });
    }

    function loadTransactions() {
      if (!hasLiveBackend || !api.transactions || !tbody) return;
      api.transactions.query({
        date: dateInput ? dateInput.value : '',
        search: searchInput ? searchInput.value : '',
        paymentType: paySelect ? paySelect.value : 'All'
      }).then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const rows = res.data.items || [];
        updateHistoryPagination(rows.length);
        if (rows.length === 0) {
          tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px;">No transactions recorded yet.</td></tr>';
          return;
        }
        tbody.innerHTML = rows.map(function (tx) {
          const pillCls = tx.paymentType === 'Online' ? 'pill-info' : 'pill-ok';
          const itemCount = (tx.items || []).reduce(function (s, i) { return s + Number(i.quantity || 0); }, 0);
          return '<tr data-tx-id="' + tx.id + '">' +
            '<td class="mono" style="font-weight:700;">#' + tx.receiptNumber + '</td>' +
            '<td class="tabular">' + escapeHtml(tx.date || '') + ', ' + escapeHtml(tx.time || '') + '</td>' +
            '<td>' + escapeHtml(tx.customerName || 'Counter') + '</td>' +
            '<td class="tabular">' + itemCount + '</td>' +
            '<td class="tabular" style="font-weight:700;">' + formatRupees(tx.total) + '</td>' +
            '<td><span class="pill ' + pillCls + '">' + escapeHtml(tx.paymentType || 'Cash') + '</span></td>' +
            '<td style="text-align:right;"><button class="btn btn-sm btn-soft js-view-tx">View Receipt</button> <button class="btn btn-sm btn-outline js-del-tx" style="color:var(--danger);">Delete</button></td>' +
            '</tr>';
        }).join('');
        tbody.querySelectorAll('.js-view-tx').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const tr = btn.closest('tr');
            navigateTo('receipt', '?txId=' + encodeURIComponent(tr ? tr.dataset.txId : ''));
          });
        });
        bindRowButtons();
      }).catch(function () {});
    }

    if (card && card.dataset.billiumHistoryBound !== '1') {
      card.dataset.billiumHistoryBound = '1';
      if (searchInput) searchInput.addEventListener('input', loadTransactions);
      if (paySelect) paySelect.addEventListener('change', loadTransactions);
      if (dateInput) dateInput.addEventListener('change', loadTransactions);
      document.querySelectorAll('.content button').forEach(function (btn) {
        const txt = btn.textContent.trim();
        if (txt.includes('Export')) {
          btn.addEventListener('click', function () {
            withAuthGate(function () {
              if (hasLiveBackend && api.export) {
                const format = txt.includes('Excel') ? 'excel' : 'pdf';
                return api.export.transactions({ format: format }).then(function (res) {
                  if (res && res.ok) showToast('Exported: ' + (res.data ? res.data.filePath : txt));
                  return res;
                });
              }
              showToast(txt + ' saved');
            });
          });
        }
      });
    }

    loadTransactions();
  }

  // 08. Sales Report & Export
  function initReportPage() {
    const monthSelect = document.querySelector('.content select');
    const dateInput = document.querySelector('.content input[type="date"]');
    const card = document.querySelector('.content .card');

    if (monthSelect && monthSelect.dataset.billiumInit !== '1') {
      monthSelect.dataset.billiumInit = '1';
      const now = new Date();
      const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      monthSelect.innerHTML =
        '<option value="' + ym + '">' + escapeHtml(monthLabel) + '</option>' +
        '<option value="all">All Time</option>';
    }
    if (dateInput && dateInput.dataset.billiumInit !== '1') {
      dateInput.dataset.billiumInit = '1';
      dateInput.value = '';
    }

    function loadReport() {
      if (!hasLiveBackend || !api.analytics) return;
      const query = dateInput && dateInput.value
        ? { date: dateInput.value }
        : { month: monthSelect && monthSelect.value !== 'all' ? monthSelect.value : '' };

      api.analytics.salesReport(query).then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const revEl = document.querySelector('.content div[style*="background:#eff6ff"] .tabular');
        const qtyEl = document.querySelector('.content div[style*="background:#f0fdf4"] .tabular');
        const dirEl = document.querySelector('.content div[style*="background:var(--surface-subtle)"] .mono');
        const tbody = document.querySelector('.content table tbody');
        if (revEl) revEl.textContent = formatRupees(res.data.totalRevenue);
        if (qtyEl) qtyEl.textContent = String(res.data.totalItemsSold);
        if (dirEl && res.data.exportDir) dirEl.textContent = res.data.exportDir;
        if (tbody && Array.isArray(res.data.items)) {
          if (res.data.items.length > 0) {
            tbody.innerHTML = res.data.items.map(function (it) {
              return '<tr><td>' + escapeHtml(it.label) + '</td><td class="tabular" style="text-align:right;font-weight:700;">' + it.qty + '</td><td class="tabular" style="text-align:right;">' + formatRupees(it.revenue) + '</td></tr>';
            }).join('');
          } else {
            tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:20px;">No item sales recorded yet.</td></tr>';
          }
        }
      }).catch(function () {});
    }

    if (card && card.dataset.billiumReportBound !== '1') {
      card.dataset.billiumReportBound = '1';
      if (monthSelect) monthSelect.addEventListener('change', function () {
        if (dateInput) dateInput.value = '';
        loadReport();
      });
      if (dateInput) dateInput.addEventListener('change', loadReport);
      document.querySelectorAll('.content button').forEach(function (btn) {
        const txt = btn.textContent.trim();
        if (txt.includes('Export')) {
          btn.addEventListener('click', function () {
            withAuthGate(function () {
              if (hasLiveBackend && api.export) {
                const format = txt.includes('CSV') ? 'csv' : 'pdf';
                return api.export.salesReport({ format: format }).then(function (res) {
                  if (res && res.ok) showToast('Exported: ' + (res.data ? res.data.filePath : txt));
                  return res;
                });
              }
              showToast(txt + ' saved');
            });
          });
        }
      });
    }

    loadReport();
  }

  // 09. Settings, Printer & Backup
  function initSettingsPage() {
    const inputs = document.querySelectorAll('.content input');
    const selects = document.querySelectorAll('.content select');

    if (inputs[0]) inputs[0].placeholder = 'Enter shop or cafe name';
    if (inputs[1]) inputs[1].placeholder = 'Enter contact number';
    if (inputs[2]) inputs[2].placeholder = 'Optional GSTIN / Tax ID';
    if (inputs[3]) inputs[3].placeholder = 'Enter store address';

    if (hasLiveBackend && api.settings) {
      api.settings.get().then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const s = res.data;
        if (inputs[0]) inputs[0].value = s.shopName || '';
        if (inputs[1]) inputs[1].value = s.shopContact || '';
        if (inputs[2]) inputs[2].value = s.gstNumber || '';
        if (inputs[3]) inputs[3].value = s.shopAddress || '';
        if (inputs[4]) inputs[4].value = s.storageDir || 'D:\\BilliumExports';
      }).catch(function () {});
    }

    function renderSettingsSubscription(lic) {
      const subBadge = document.getElementById('settings-sub-badge');
      const subStatus = document.getElementById('settings-sub-status');
      const planBtns = document.querySelectorAll('#settings-subscription-card [data-subscribe-plan]');
      if (!subStatus) return;

      const active = lic || currentLicense;
      if (active && active.mode === 'licensed') {
        const label = active.planLabel || active.plan || 'Active Plan';
        const expText = active.subscriptionExpiresAt
          ? 'Valid until ' + new Date(active.subscriptionExpiresAt).toLocaleDateString()
          : (active.daysRemaining != null ? active.daysRemaining + 'd remaining' : 'Active');
        if (subBadge) {
          subBadge.className = 'pill pill-ok';
          subBadge.textContent = label;
        }
        subStatus.innerHTML = 'Current Plan: <strong>' + escapeHtml(label) + '</strong> • ' + escapeHtml(expText);
      } else if (active && (active.expired || active.mode === 'expired')) {
        const isTrial = !active.plan || active.plan === 'trial-5-day';
        if (subBadge) {
          subBadge.className = 'pill pill-danger';
          subBadge.textContent = isTrial ? 'Trial Expired' : 'Expired';
        }
        subStatus.innerHTML = isTrial
          ? 'Current Plan: <strong>5-Day Free Trial Ended</strong> • Subscribe below to unlock features.'
          : 'Current Plan: <strong>' + escapeHtml(active.planLabel || 'Subscription') + ' Ended</strong> • Renew below to unlock features.';
      } else {
        const days = active && active.daysRemaining != null ? active.daysRemaining : 5;
        if (subBadge) {
          subBadge.className = 'pill pill-demo';
          subBadge.textContent = '5-Day Free Trial • ' + days + 'd left';
        }
        subStatus.innerHTML = 'Current Plan: <strong>5-Day Free Trial (' + days + 'd left)</strong> • Upgrade anytime below.';
      }

      planBtns.forEach(function (btn) {
        const isCurrent = Boolean(active && active.mode === 'licensed' && active.plan === btn.dataset.subscribePlan);
        btn.style.outline = isCurrent ? '2px solid #16a34a' : '';
      });
    }

    renderSettingsSubscription(currentLicense);
    if (hasLiveBackend && api.license && api.license.getStatus) {
      api.license.getStatus().then(function (r) {
        if (r && r.ok && r.data) renderSettingsSubscription(currentLicense || r.data);
      }).catch(function () {});
    }

    const rzpNoteEl = document.getElementById('settings-razorpay-note');
    if (rzpNoteEl && hasLiveBackend && api.license && api.license.getPaymentConfig) {
      api.license.getPaymentConfig().then(function (cfgRes) {
        if (cfgRes && cfgRes.ok && cfgRes.data) {
          if (cfgRes.data.configured) {
            rzpNoteEl.innerHTML = 'Payments via <strong>Razorpay</strong> • <span style="color:var(--success);font-weight:600;">Gateway Ready</span> (' + escapeHtml(cfgRes.data.keyId) + ')';
          } else {
            rzpNoteEl.innerHTML = 'Payments via <strong>Razorpay</strong> • <span style="color:var(--warning);font-weight:600;">Keys not set</span> (add RAZORPAY_KEY_ID &amp; RAZORPAY_KEY_SECRET in billium/server/.env)';
          }
        }
      }).catch(function () {});
    }

    const contentEl = document.querySelector('.content');
    if (contentEl && contentEl.dataset.billiumSettingsBound === '1') return;
    if (contentEl) contentEl.dataset.billiumSettingsBound = '1';

    document.querySelectorAll('#settings-subscription-card [data-subscribe-plan]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        withAuthGate(function () {
          return initiateSubscriptionPayment(btn.dataset.subscribePlan, {
            onActivated: function (data) {
              const lic = data && data.license ? data.license : null;
              if (lic) renderSettingsSubscription(lic);
              showToast((lic && lic.planLabel ? lic.planLabel : 'Subscription') + ' activated via Razorpay!');
            }
          });
        });
      });
    });

    document.querySelectorAll('.content button:not([data-route]):not([data-subscribe-plan])').forEach(function (btn) {
      const txt = btn.textContent.trim();
      btn.addEventListener('click', function () {
        withAuthGate(function () {
          if (!hasLiveBackend) {
            showToast(txt + ' completed');
            return;
          }
          if (txt === 'Save Settings' && api.settings) {
            return api.settings.save({
              shopName: inputs[0] ? inputs[0].value.trim() : '',
              shopContact: inputs[1] ? inputs[1].value.trim() : '',
              gstNumber: inputs[2] ? inputs[2].value.trim() : '',
              shopAddress: inputs[3] ? inputs[3].value.trim() : '',
              storageDir: inputs[4] ? inputs[4].value.trim() : 'D:\\BilliumExports',
              printerName: selects[0] ? selects[0].value : '',
              paperWidth: selects[1] ? selects[1].value : '80mm'
            }).then(function (res) {
              if (res && res.ok) {
                applyAuthenticatedChrome();
                showToast('Settings saved');
              }
              return res;
            });
          } else if (txt === 'Run Test Print' && api.printer) {
            return api.printer.testPrint().then(function (res) {
              if (res && res.ok) showToast('Test print dispatched');
              return res;
            });
          } else if (txt === 'Browse' && api.export) {
            return api.export.pickDirectory().then(function (res) {
              if (res && res.ok && res.data && inputs[4]) inputs[4].value = res.data;
              if (res && res.ok) showToast('Storage directory updated');
              return res;
            });
          } else if (txt.includes('Backup Data') && api.backup) {
            return api.backup.create('json').then(function (res) {
              if (res && res.ok) showToast('Backup saved: ' + (res.data ? res.data.filePath : 'done'));
              return res;
            });
          } else if (txt.includes('Restore Backup') && api.backup) {
            return api.backup.restore().then(function (res) {
              if (res && res.ok) showToast('Backup restored');
              return res;
            });
          } else {
            showToast(txt + ' completed');
          }
        });
      });
    });
  }

  // 10. Help & Diagnostics
  function initHelpPage() {
    const contentEl = document.querySelector('.content');
    if (contentEl && contentEl.dataset.billiumHelpBound === '1') return;
    if (contentEl) contentEl.dataset.billiumHelpBound = '1';
    document.querySelectorAll('.content button:not([data-route])').forEach(function (btn) {
      btn.addEventListener('click', function () {
        withAuthGate(function () {
          if (hasLiveBackend && api.diagnostics) {
            return api.diagnostics.exportSupportBundle().then(function (res) {
              if (res && res.ok) showToast('Support bundle exported via billium diagnostics');
              return res;
            });
          }
          showToast('Support bundle exported to D:\\BilliumExports\\');
        });
      });
    });
  }

  // 11. Kitchen Display System (KDS)
  function initKdsPage() {
    const tabs = Array.from(document.querySelectorAll('.station-tab'));
    const grid = document.querySelector('.ticket-grid');

    function updateStationCounts(list) {
      const arr = Array.isArray(list) ? list : [];
      const countBy = {
        all: arr.length,
        bev: arr.filter(function (t) { return String(t.stationId || '').toLowerCase().includes('bev'); }).length,
        grill: arr.filter(function (t) { return String(t.stationId || '').toLowerCase().includes('grill'); }).length,
        kitchen: arr.filter(function (t) {
          const s = String(t.stationId || 'kitchen').toLowerCase();
          return !s.includes('bev') && !s.includes('grill');
        }).length
      };
      tabs.forEach(function (tab) {
        const label = tab.textContent.toLowerCase();
        if (label.includes('all')) tab.textContent = 'All Stations (' + countBy.all + ')';
        else if (label.includes('beverage')) tab.textContent = 'Beverages (' + countBy.bev + ')';
        else if (label.includes('grill')) tab.textContent = 'Grill & Sandwiches (' + countBy.grill + ')';
        else if (label.includes('main kitchen')) tab.textContent = 'Main Kitchen (' + countBy.kitchen + ')';
      });
    }

    function wireTickets() {
      const tickets = Array.from(document.querySelectorAll('.ticket'));
      tabs.forEach(function (tab) {
        if (tab.dataset.billiumTabBound === '1') return;
        tab.dataset.billiumTabBound = '1';
        tab.addEventListener('click', function () {
          tabs.forEach(function (t) { t.classList.remove('active'); });
          tab.classList.add('active');
          const label = tab.textContent.toLowerCase();
          Array.from(document.querySelectorAll('.ticket')).forEach(function (card) {
            const text = card.textContent.toLowerCase();
            if (label.includes('all')) card.style.display = '';
            else if (label.includes('beverage')) card.style.display = text.includes('beverage') ? '' : 'none';
            else if (label.includes('grill')) card.style.display = text.includes('grill') ? '' : 'none';
            else if (label.includes('main kitchen')) card.style.display = text.includes('main kitchen') ? '' : 'none';
          });
        });
      });

      tickets.forEach(function (card) {
        const badge = card.querySelector('.ticket-head .pill');
        const ticketId = card.dataset.ticketId;
        card.querySelectorAll('.ticket-foot button').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const txt = btn.textContent.trim();
            withAuthGate(function () {
              if (txt === 'Acknowledge & Start') {
                const applyStart = function () {
                  card.className = 'ticket warning';
                  if (badge) { badge.className = 'pill pill-demo tabular'; badge.textContent = 'PREPARING 00:01'; }
                  btn.className = 'btn btn-success';
                  btn.textContent = 'Mark Ready';
                  showToast('Ticket started in kitchen');
                };
                if (hasLiveBackend && api.kds && ticketId) {
                  return api.kds.updateStatus(ticketId, 'preparing').then(function (res) {
                    if (res && res.ok) applyStart();
                    return res;
                  });
                }
                applyStart();
              } else if (txt === 'Mark Ready') {
                const applyReady = function () {
                  card.className = 'ticket ready';
                  if (badge) { badge.className = 'pill pill-ok tabular'; badge.textContent = 'READY NOW'; }
                  btn.className = 'btn btn-outline';
                  btn.style.cssText = 'flex:1;background:#1e293b;color:#fff;border-color:#334155;';
                  btn.textContent = 'Mark Served';
                  showToast('Ticket marked READY');
                };
                if (hasLiveBackend && api.kds && ticketId) {
                  return api.kds.updateStatus(ticketId, 'ready').then(function (res) {
                    if (res && res.ok) applyReady();
                    return res;
                  });
                }
                applyReady();
              } else if (txt === 'Mark Served') {
                const applyServed = function () {
                  card.style.opacity = '0.45';
                  showToast('Ticket marked SERVED');
                };
                if (hasLiveBackend && api.kds && ticketId) {
                  return api.kds.updateStatus(ticketId, 'served').then(function (res) {
                    if (res && res.ok) applyServed();
                    return res;
                  });
                }
                applyServed();
              } else if (txt === 'Reprint') {
                if (hasLiveBackend && api.kds && ticketId) {
                  return api.kds.reprintTicket(ticketId).then(function (res) {
                    if (res && res.ok) showToast('Reprinting kitchen ticket…');
                    return res;
                  });
                }
                showToast('Reprinting kitchen ticket…');
              }
            });
          });
        });
      });
    }

    if (hasLiveBackend && api.kds && grid) {
      api.kds.listTickets('all').then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data)) return;
        updateStationCounts(res.data);
        if (res.data.length === 0) {
          grid.innerHTML =
            '<div style="grid-column:1/-1;background:#ffffff;border:1px dashed #cbd5e1;border-radius:12px;padding:42px 24px;text-align:center;color:#64748b;">' +
            '<div style="font-size:16px;font-weight:700;color:#0f172a;margin-bottom:6px;">No Active Kitchen Tickets</div>' +
            '<div style="font-size:13px;">Orders sent from POS Billing will appear here automatically.</div>' +
            '</div>';
          wireTickets();
          return;
        }
        grid.innerHTML = res.data.map(function (t) {
          const cls = t.status === 'overdue' ? 'overdue' : t.status === 'preparing' ? 'warning' : t.status === 'ready' ? 'ready' : 'new';
          const pillCls = t.status === 'overdue' ? 'pill-danger' : t.status === 'preparing' ? 'pill-demo' : t.status === 'ready' ? 'pill-ok' : 'pill-info';
          const badgeText = String(t.status || 'new').toUpperCase() + ' ' + (t.elapsed || '00:01');
          const itemsHtml = (t.items || []).map(function (it) {
            return '<div class="ticket-item"><div>' + escapeHtml(it.name) + (it.note ? '<div class="ticket-note">Note: ' + escapeHtml(it.note) + '</div>' : '') + '</div></div>';
          }).join('');
          let footHtml = '<button class="btn btn-primary" style="flex:1;">Acknowledge &amp; Start</button>';
          if (t.status === 'overdue' || t.status === 'preparing') {
            footHtml = '<button class="btn btn-success" style="flex:1;">Mark Ready</button><button class="btn btn-outline" style="background:#1e293b;color:#fff;border-color:#334155;">Reprint</button>';
          } else if (t.status === 'ready') {
            footHtml = '<button class="btn btn-outline" style="flex:1;background:#1e293b;color:#fff;border-color:#334155;">Mark Served</button>';
          }
          return '<div class="ticket ' + cls + '" data-ticket-id="' + t.id + '">' +
            '<div class="ticket-head"><div><strong class="mono" style="font-size:17px;">#' + escapeHtml(t.receiptNumber) + '</strong> <span style="font-size:12px;">• ' + escapeHtml(t.customerName) + '</span></div>' +
            '<span class="pill ' + pillCls + ' tabular">' + escapeHtml(badgeText) + '</span></div>' +
            '<div class="ticket-body"><div style="font-size:12px;color:#94a3b8;">Station: ' + escapeHtml(t.stationLabel || t.stationId) + '</div>' + itemsHtml + '</div>' +
            '<div class="ticket-foot">' + footHtml + '</div></div>';
        }).join('');
        wireTickets();
      }).catch(function () {});
    }
  }

  // 12. Login & Sign Up (connected strictly to billium backend + 5-day trial + subscription)
  function initAuthPage() {
    const tabLogin = document.getElementById('tab-login');
    const tabSignup = document.getElementById('tab-signup');
    const formLogin = document.getElementById('form-login');
    const formSignup = document.getElementById('form-signup');
    const statusEl = document.getElementById('auth-status');
    const connPill = document.getElementById('backend-conn-pill');
    const subPanel = document.getElementById('subscription-panel');
    const closeBtn = document.getElementById('auth-close-btn');
    const switchToSignup = document.getElementById('switch-to-signup');
    const switchToLogin = document.getElementById('switch-to-login');

    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        if (isInIframe) {
          try {
            window.parent.postMessage({ type: 'billium:back' }, '*');
          } catch (_) {}
          return;
        }
        if (window.history.length > 1 && document.referrer) {
          window.history.back();
        } else {
          navigateTo('dashboard');
        }
      });
    }

    if (!tabLogin || !tabSignup || !formLogin || !formSignup) return;

    function setStatus(kind, msg) {
      if (!statusEl) return;
      if (!msg) {
        statusEl.className = 'status-msg';
        statusEl.textContent = '';
        return;
      }
      statusEl.className = 'status-msg ' + (kind === 'ok' ? 'ok' : 'err');
      statusEl.textContent = msg;
    }

    function setMode(mode) {
      const isSignup = mode === 'signup';
      tabLogin.classList.toggle('active', !isSignup);
      tabSignup.classList.toggle('active', isSignup);
      formLogin.classList.toggle('hidden', isSignup);
      formSignup.classList.toggle('hidden', !isSignup);
      setStatus('', '');
    }

    tabLogin.addEventListener('click', function () { setMode('login'); });
    tabSignup.addEventListener('click', function () { setMode('signup'); });
    if (switchToSignup) {
      switchToSignup.addEventListener('click', function (e) {
        e.preventDefault();
        setMode('signup');
      });
    }
    if (switchToLogin) {
      switchToLogin.addEventListener('click', function (e) {
        e.preventDefault();
        setMode('login');
      });
    }

    const params = new URLSearchParams(window.location.search || '');
    if (params.get('mode') === 'signup') setMode('signup');
    const nextRoute = ROUTES[params.get('next')] ? params.get('next') : 'pos';

    // Verify backend connection immediately on load
    if (api && api.auth && api.auth.session) {
      api.auth.session().then(function (res) {
        if (res && res.ok) {
          if (connPill) {
            const storage = res.data && res.data.storage === 'mongodb' ? 'MongoDB' : 'Local Store';
            connPill.className = res.data && res.data.storage === 'mongodb' ? 'pill pill-ok' : 'pill pill-warn';
            connPill.textContent = 'Connected (' + storage + ')';
          }
          if (res.data && res.data.license && res.data.license.expired && subPanel) {
            showExpiredPanel(res.data.license);
          }
        } else if (connPill) {
          connPill.className = 'pill pill-danger';
          connPill.textContent = 'Backend Disconnected (run: cd billium && npm run auth)';
        }
      });
    } else if (connPill) {
      connPill.className = 'pill pill-danger';
      connPill.textContent = 'Backend API Unavailable';
    }

    function showExpiredPanel(lic) {
      if (!subPanel) return;
      const isTrial = !lic || !lic.plan || lic.plan === 'trial-5-day';
      const titleEl = document.getElementById('sub-panel-title');
      const descEl = document.getElementById('sub-panel-desc');
      if (titleEl) {
        titleEl.textContent = isTrial
          ? '5-Day Trial Expired'
          : (lic.planLabel || 'Subscription') + ' Ended';
      }
      if (descEl) {
        descEl.textContent = isTrial
          ? 'Your 5-day trial has ended. Choose a subscription plan to continue using all Billium features:'
          : 'Your ' + (lic.planLabel || 'paid') + ' subscription has ended. Choose a plan below to renew and continue using all Billium features:';
      }
      subPanel.classList.remove('hidden');
    }

    function wireSubscribeButtons() {
      if (!subPanel) return;
      subPanel.querySelectorAll('[data-subscribe-plan]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          initiateSubscriptionPayment(btn.dataset.subscribePlan, {
            onError: function (msg) {
              setStatus('err', msg || 'Razorpay payment failed.');
            },
            onActivated: function (data) {
              const lic = data && data.license ? data.license : {};
              const expText = lic.subscriptionExpiresAt
                ? 'Active until ' + new Date(lic.subscriptionExpiresAt).toLocaleDateString()
                : 'Subscription active';
              setStatus('ok', (lic.planLabel || 'Subscription') + ' paid via Razorpay (' + expText + '). Redirecting…');
              setTimeout(function () { navigateTo(nextRoute); }, 550);
            }
          });
        });
      });
    }
    wireSubscribeButtons();

    formLogin.addEventListener('submit', function (e) {
      e.preventDefault();
      const email = (document.getElementById('login-email') || {}).value || '';
      const password = (document.getElementById('login-password') || {}).value || '';

      if (!api || !api.auth) {
        setStatus('err', 'Billium backend API is not loaded.');
        return;
      }

      api.auth.login({ email: email, password: password }).then(function (res) {
        if (!res || !res.ok) {
          setStatus('err', (res && res.error && res.error.message) || 'Login failed.');
          return;
        }
        const lic = res.data && res.data.license ? res.data.license : {};
        if (res.data && res.data.expired) {
          const isTrial = !lic || !lic.plan || lic.plan === 'trial-5-day';
          setStatus(
            'err',
            isTrial
              ? 'Your 5-day free trial has expired. Please buy a subscription below to continue.'
              : 'Your ' + (lic.planLabel || 'Pro') + ' subscription has ended. Please renew below to continue.'
          );
          showExpiredPanel(lic);
          return;
        }
        const trialText = lic.mode === 'licensed'
          ? 'Subscribed (' + (lic.plan || 'Pro') + ')'
          : '5-Day Trial (' + (lic.daysRemaining != null ? lic.daysRemaining : 5) + 'd left)';
        setStatus('ok', 'Signed in as ' + res.data.user.name + ' • ' + trialText + '. Redirecting…');
        setTimeout(function () { navigateTo(nextRoute); }, 550);
      });
    });

    formSignup.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = (document.getElementById('signup-name') || {}).value || '';
      const email = (document.getElementById('signup-email') || {}).value || '';
      const role = (document.getElementById('signup-role') || {}).value || 'cashier';
      const password = (document.getElementById('signup-password') || {}).value || '';

      if (!api || !api.auth) {
        setStatus('err', 'Billium backend API is not loaded.');
        return;
      }

      api.auth.signup({ name: name, email: email, role: role, password: password }).then(function (res) {
        if (!res || !res.ok) {
          setStatus('err', (res && res.error && res.error.message) || 'Signup failed.');
          return;
        }
        const lic = res.data && res.data.license ? res.data.license : {};
        const expiryStr = lic.trialExpiresAt ? new Date(lic.trialExpiresAt).toLocaleDateString() : '5 days';
        setStatus('ok', 'Account created! 5-day free trial active until ' + expiryStr + '. Redirecting…');
        setTimeout(function () { navigateTo(nextRoute); }, 700);
      });
    });
  }
})();
