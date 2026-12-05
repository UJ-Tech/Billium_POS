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

  const isWelcomePage = path.includes('01_welcome_activation') || pageTitle.includes('Welcome');
  const isAuthPage = path.includes('/auth/') || path.includes('\\auth\\') || pageTitle.includes('Login');

  function showSubscriptionGate(licData) {
    if (isInIframe || isWelcomePage || isAuthPage) return;
    if (document.getElementById('billium-sub-gate')) return;

    const overlay = document.createElement('div');
    overlay.id = 'billium-sub-gate';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);' +
      'display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,"Segoe UI",system-ui,sans-serif;';

    overlay.innerHTML =
      '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;max-width:480px;width:100%;padding:28px;box-shadow:0 25px 60px rgba(15,23,42,0.28);">' +
      '<span class="pill pill-danger" style="margin-bottom:12px;">5-Day Trial Expired</span>' +
      '<h2 style="font-size:22px;font-weight:800;margin-bottom:8px;color:#0f172a;">Subscription Required to Continue</h2>' +
      '<p style="font-size:13.5px;color:#475569;margin-bottom:18px;">Your 5-day free trial' +
      (licData && licData.licenseeName ? ' for <strong>' + escapeHtml(licData.licenseeName) + '</strong>' : '') +
      ' has ended. Choose a subscription plan below to unlock POS, KDS, Reports, and Backups.</p>' +
      '<div style="display:grid;gap:10px;margin-bottom:16px;">' +
      '<button type="button" class="btn btn-outline js-buy-plan" data-plan="pro-monthly" style="justify-content:space-between;width:100%;"><span>Monthly Pro</span><strong>₹499 / mo</strong></button>' +
      '<button type="button" class="btn btn-primary js-buy-plan" data-plan="pro-yearly" style="justify-content:space-between;width:100%;"><span>Yearly Pro (Best Value)</span><strong>₹3,999 / yr</strong></button>' +
      '<button type="button" class="btn btn-success js-buy-plan" data-plan="lifetime-pc" style="justify-content:space-between;width:100%;"><span>One-Time PC License</span><strong>₹7,999</strong></button>' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#64748b;">' +
      '<a href="../auth/code.html" style="color:#4f46e5;font-weight:600;text-decoration:none;">Switch Account</a>' +
      '<a href="../01_welcome_activation/code.html" style="color:#475569;text-decoration:none;">Welcome Screen</a>' +
      '</div></div>';

    document.body.appendChild(overlay);
    overlay.querySelectorAll('.js-buy-plan').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!hasLiveBackend || !api.license) return;
        api.license.subscribe({ plan: btn.dataset.plan }).then(function (res) {
          if (res && res.ok) {
            overlay.remove();
            showToast('Subscription activated! Full access unlocked.');
            setTimeout(function () { window.location.reload(); }, 500);
          } else {
            showToast((res && res.error && res.error.message) || 'Subscription failed');
          }
        });
      });
    });
  }

  // Sync topbar shop/mode pills & 5-day trial status from billium backend
  if (hasLiveBackend && api.settings && api.license) {
    Promise.all([api.settings.get(), api.license.getStatus()])
      .then(function (results) {
        const settingsRes = results[0];
        const licRes = results[1];
        if (settingsRes && settingsRes.ok && settingsRes.data) {
          const brandName = document.querySelector('.brand-name');
          if (brandName && settingsRes.data.shopName) {
            brandName.textContent = settingsRes.data.shopName;
          }
        }
        if (licRes && licRes.ok && licRes.data) {
          const lic = licRes.data;
          const modePill = document.querySelector('.topbar-right .pill-demo');
          if (modePill) {
            if (lic.mode === 'licensed') {
              modePill.className = 'pill pill-ok';
              modePill.textContent = 'Subscribed (' + (lic.plan || 'Pro') + ')';
            } else if (lic.expired || lic.mode === 'expired') {
              modePill.className = 'pill pill-danger';
              modePill.textContent = 'Trial Expired — Upgrade';
            } else {
              const days = lic.daysRemaining != null ? lic.daysRemaining : 5;
              modePill.className = 'pill pill-demo';
              modePill.textContent = '5-Day Trial • ' + days + 'd left';
            }
          }
          if (lic.expired || lic.mode === 'expired') {
            showSubscriptionGate(lic);
          }
        }
      })
      .catch(function () {});
  }

  // Click delegation for all [data-route], Dashboard auth gate, brand, and [data-action]
  document.addEventListener('click', function (e) {
    // On Dashboard, clicking any button always renders the Login / Sign Up page
    if (isDashboardPage && !isInIframe) {
      const dashBtn = e.target.closest('button, [data-route], .brand');
      if (dashBtn) {
        e.preventDefault();
        const intended = dashBtn.dataset ? dashBtn.dataset.route : '';
        const query = intended && ROUTES[intended] ? '?next=' + encodeURIComponent(intended) : '';
        navigateTo('auth', query);
        return;
      }
    }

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
      navigateTo('welcome');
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
    brandEl.title = isDashboardPage ? 'Sign In / Sign Up' : 'Return to Welcome & Activation';
  }

  // Screen-specific wiring
  if (path.includes('01_welcome_activation') || pageTitle.includes('Welcome')) {
    initWelcomePage();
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
  } else if (path.includes('/auth/') || path.includes('\\auth\\') || pageTitle.includes('Login')) {
    initAuthPage();
  }

  // 01. Welcome & Activation
  function initWelcomePage() {
    const copyBtn = Array.from(document.querySelectorAll('button')).find(
      function (b) { return b.textContent.trim() === 'Copy'; }
    );
    const hwidSpan = document.querySelector('.fp-box .mono');

    if (hasLiveBackend && api.license) {
      api.license.getStatus().then(function (res) {
        if (res && res.ok && res.data && res.data.machineFingerprint && hwidSpan) {
          hwidSpan.textContent = 'HWID: ' + res.data.machineFingerprint;
        }
      }).catch(function () {});
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        const text = (hwidSpan ? hwidSpan.textContent.replace('HWID:', '').trim() : 'COUNTER01-WIN32-X64-I5');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(function () {});
        }
        showToast('Copied HWID: ' + text);
      });
    }

    const demoBtn = document.querySelector('[data-route="pos"]');
    if (demoBtn && !isInIframe && hasLiveBackend && api.license) {
      demoBtn.dataset.billiumHandled = 'true';
      demoBtn.addEventListener('click', function (e) {
        e.preventDefault();
        api.license.switchDemo().finally(function () {
          navigateTo('pos');
        });
      });
    }

    const activateBtn = document.querySelector('[data-route="dashboard"]');
    if (activateBtn && !isInIframe && hasLiveBackend && api.license) {
      activateBtn.dataset.billiumHandled = 'true';
      activateBtn.addEventListener('click', function (e) {
        e.preventDefault();
        api.license.activateFile().finally(function () {
          navigateTo('dashboard');
        });
      });
    }
  }

  // 02. Dashboard Overview (loads live KPIs; clicks still route to auth/code.html)
  function initDashboardPage() {
    if (!hasLiveBackend || !api.analytics) return;
    api.analytics.dashboard().then(function (res) {
      if (!res || !res.ok || !res.data) return;
      const d = res.data;
      const kpiCards = document.querySelectorAll('.content > div:first-child > .card');
      if (kpiCards.length >= 4) {
        const revEl = kpiCards[0].querySelector('.tabular');
        const billsEl = kpiCards[1].querySelector('.tabular');
        const onlineEl = kpiCards[2].querySelector('div:nth-child(2)');
        const cashEl = kpiCards[2].querySelector('div:nth-child(3)');
        const kdsEl = kpiCards[3].querySelector('div:nth-child(2)');
        const heldEl = kpiCards[3].querySelector('div:nth-child(3)');
        if (revEl) revEl.textContent = formatRupees(d.todayRevenue);
        if (billsEl) billsEl.textContent = String(d.todayBills);
        if (onlineEl) onlineEl.innerHTML = formatRupees(d.onlineRevenue).replace('.00', '') + ' <span style="font-size:13px;font-weight:500;color:var(--text-muted);">Online</span>';
        const pct = d.todayRevenue > 0 ? Math.round((d.cashRevenue / d.todayRevenue) * 100) : 0;
        if (cashEl) cashEl.textContent = formatRupees(d.cashRevenue).replace('.00', '') + ' Cash • ' + pct + '%';
        if (kdsEl) kdsEl.innerHTML = String(d.activeKdsCount) + ' <span style="font-size:13px;font-weight:500;color:var(--text-muted);">KDS Tickets</span>';
        if (heldEl) heldEl.textContent = String(d.heldCount) + ' Held Orders waiting';
      }

      const tbody = document.querySelector('.content table tbody');
      if (tbody && Array.isArray(d.topSellers) && d.topSellers.length > 0) {
        tbody.innerHTML = d.topSellers.map(function (item) {
          return '<tr><td><strong>' + escapeHtml(item.name) + '</strong> <span style="color:var(--text-muted);">(' + escapeHtml(item.variantName || 'Regular') + ')</span></td>' +
            '<td class="tabular" style="text-align:right;font-weight:700;">' + item.qty + '</td>' +
            '<td class="tabular" style="text-align:right;">' + formatRupees(item.revenue) + '</td></tr>';
        }).join('');
      }
    }).catch(function () {});
  }

  // 03. POS Order Entry
  function initPosPage() {
    const cards = document.querySelectorAll('.content > div > .card');
    if (cards.length < 2) return;
    const leftCard = cards[0];
    const rightCard = cards[1];

    const searchInput = leftCard.querySelector('input[type="text"]');
    const catalogScroll = leftCard.querySelector('div[style*="overflow-y:auto"]');
    const filterPills = Array.from(leftCard.querySelectorAll('.pill'));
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
        const headerText = (block.firstElementChild ? block.firstElementChild.textContent : '').toLowerCase();
        const catMatch = !activeCategory || activeCategory === 'all' || headerText.includes(activeCategory);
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

    filterPills.forEach(function (pill) {
      pill.style.cursor = 'pointer';
      pill.addEventListener('click', function () {
        filterPills.forEach(function (p) {
          p.classList.remove('pill-info');
          p.classList.add('pill-neutral');
        });
        pill.classList.remove('pill-neutral');
        pill.classList.add('pill-info');
        const label = pill.textContent.toLowerCase();
        if (label.startsWith('all')) selectedCat = 'all';
        else if (label.includes('beverage')) selectedCat = 'beverage';
        else if (label.includes('sandwich')) selectedCat = 'sandwich';
        else if (label.includes('snack') || label.includes('maggi')) selectedCat = 'sandwich';
        applyCatalogFilter(selectedCat);
      });
    });

    const allCatBtn = leftCard.querySelector('button.btn-outline');
    if (allCatBtn) {
      allCatBtn.addEventListener('click', function () {
        selectedCat = 'all';
        if (searchInput) searchInput.value = '';
        filterPills.forEach(function (p, idx) {
          p.classList.toggle('pill-info', idx === 0);
          p.classList.toggle('pill-neutral', idx !== 0);
        });
        applyCatalogFilter('all');
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        applyCatalogFilter(selectedCat);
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

    if (cartContainer) Array.from(cartContainer.children).forEach(wireCartLine);
    if (discountInput) discountInput.addEventListener('input', recalcCart);

    const clearBtn = rightCard.querySelector('button.btn-danger');
    if (clearBtn && cartContainer) {
      clearBtn.addEventListener('click', function () {
        cartContainer.innerHTML = '';
        recalcCart();
        showToast('Order cart cleared');
      });
    }

    // Load menu, held count, and optional recalled held order from billium backend
    if (hasLiveBackend && api.menu) {
      api.menu.list().then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data) || res.data.length === 0 || !catalogScroll) return;
        const grouped = new Map();
        res.data.forEach(function (item) {
          const cat = item.category || 'General';
          if (!grouped.has(cat)) grouped.set(cat, []);
          grouped.get(cat).push(item);
        });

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
      }).catch(function () { bindMenuRows(); });
    } else {
      bindMenuRows();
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
      if (recallId && cartContainer) {
        api.order.recallHeld(recallId).then(function (res) {
          if (!res || !res.ok || !res.data) return;
          const order = res.data;
          cartContainer.innerHTML = '';
          if (customerInput) customerInput.value = order.customerName || '';
          if (discountInput) discountInput.value = String(order.discountPercent || 0);
          if (paymentSelect && order.paymentType) paymentSelect.value = order.paymentType;
          (order.items || []).forEach(function (it) {
            addCartLine(it.itemId, it.variantIndex, it.name, it.variantName, it.unitPrice, it.quantity);
          });
          showToast('Recalled order for ' + (order.customerName || 'customer'));
        }).catch(function () {});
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
          api.order.hold(payload).then(function () {
            navigateTo('held-orders');
          });
        });
      }

      const sendKdsBtn = rightCard.querySelector('button[data-route="kds"]');
      if (sendKdsBtn && !isInIframe && api.kds) {
        sendKdsBtn.dataset.billiumHandled = 'true';
        sendKdsBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const payload = readCartPayload();
          api.kds.sendOrder({
            receiptNumber: 'NEW',
            customerName: payload.customerName || 'Counter',
            stationId: 'kitchen',
            items: payload.items.map(function (it) {
              return { name: it.quantity + 'x ' + it.name + ' (' + it.variantName + ')' };
            })
          }).then(function () {
            navigateTo('kds');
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
          api.order.checkout(payload).then(function (res) {
            if (res && res.ok && res.data) {
              navigateTo('receipt', '?txId=' + encodeURIComponent(res.data.id));
            } else {
              showToast((res && res.error && res.error.message) || 'Checkout failed');
            }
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
            const orderCard = btn.closest('div[style*="border:1.5px"]');
            if (orderCard) orderCard.remove();
            if (heading) {
              heading.textContent = 'Parked / Held Orders (' + document.querySelectorAll('div[style*="border:1.5px"]').length + ')';
            }
            showToast('Held order discarded');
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
          api.order.deleteHeld(id).then(function () {
            if (card) card.remove();
            if (heading) {
              heading.textContent = 'Parked / Held Orders (' + grid.querySelectorAll('[data-held-id]').length + ')';
            }
            showToast('Held order discarded');
          });
        });
      });

      grid.querySelectorAll('.js-recall-held').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const card = btn.closest('[data-held-id]');
          const id = card ? card.dataset.heldId : '';
          navigateTo('pos', '?recall=' + encodeURIComponent(id));
        });
      });
    }).catch(bindStaticDiscard);
  }

  // 05. Receipt Preview & Print
  function initReceiptPage() {
    const params = new URLSearchParams(window.location.search || '');
    const txId = params.get('txId');

    if (hasLiveBackend && api.transactions) {
      Promise.all([api.transactions.getById(txId), api.settings.get()]).then(function (results) {
        const txRes = results[0];
        const setRes = results[1];
        const mono = document.querySelector('.card .mono');
        if (!mono || !txRes || !txRes.ok || !txRes.data) return;
        const tx = txRes.data;
        const st = (setRes && setRes.ok && setRes.data) ? setRes.data : {};
        const itemsRows = (tx.items || []).map(function (it) {
          const label = it.name + (it.variantName && it.variantName !== 'Regular' ? ' (' + it.variantName + ')' : '');
          return '<div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>' + escapeHtml(label) + '</span><span>' + it.quantity + ' &nbsp;&nbsp;&nbsp; ' + formatRupees(it.unitPrice * it.quantity) + '</span></div>';
        }).join('');

        mono.innerHTML =
          '<div style="text-align:center;margin-bottom:12px;">' +
          '<div style="font-size:18px;font-weight:800;">' + escapeHtml(String(st.shopName || 'SUNRISE CAFE').toUpperCase()) + '</div>' +
          '<div style="font-size:12px;color:#475569;">' + escapeHtml(st.shopAddress || '14 MG Road, Indiranagar') + '</div>' +
          '<div style="font-size:12px;color:#475569;">Ph: ' + escapeHtml(st.shopContact || '+91 98765 43210') + ' • GSTIN: ' + escapeHtml(st.gstNumber || '29ABCDE1234F1Z5') + '</div></div>' +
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

    const printBtn = Array.from(document.querySelectorAll('button')).find(
      function (b) { return b.textContent.includes('Print Receipt'); }
    );
    const drawerBtn = Array.from(document.querySelectorAll('button')).find(
      function (b) { return b.textContent.includes('Kick Cash Drawer'); }
    );
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        if (hasLiveBackend && api.printer) api.printer.printReceipt(txId || 104);
        showToast('Sending receipt to printer…');
        if (!isInIframe) window.print();
      });
    }
    if (drawerBtn) {
      drawerBtn.addEventListener('click', function () {
        if (hasLiveBackend && api.printer) api.printer.openCashDrawer();
        showToast('Cash drawer pulse sent');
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
    let editingId = 1;

    function bindListButtons() {
      listCard.querySelectorAll('button').forEach(function (btn) {
        const txt = btn.textContent.trim();
        if (txt === 'Edit') {
          btn.addEventListener('click', function () {
            const itemRow = btn.closest('[data-menu-id]') || btn.closest('div[style*="justify-content:space-between"]');
            const strongs = itemRow ? itemRow.querySelectorAll('strong') : [];
            const idx = strongs[0] ? strongs[0].textContent.trim() : '#1';
            const name = strongs[1] ? strongs[1].textContent.trim() : 'Item';
            editingId = itemRow && itemRow.dataset.menuId ? Number(itemRow.dataset.menuId) : null;
            if (editorHeading) editorHeading.textContent = 'Edit Item (' + idx + ')';
            const inputs = editor.querySelectorAll('input');
            if (inputs[0]) inputs[0].value = name;
            if (inputs[1]) inputs[1].value = idx.replace('#', '');
            if (inputs[2] && itemRow && itemRow.dataset.category) inputs[2].value = itemRow.dataset.category;
            showToast('Loaded ' + name + ' into editor');
          });
        } else if (txt === 'Delete') {
          btn.addEventListener('click', function () {
            const itemRow = btn.closest('[data-menu-id]') || btn.closest('div[style*="justify-content:space-between"]');
            const id = itemRow && itemRow.dataset.menuId ? Number(itemRow.dataset.menuId) : null;
            if (hasLiveBackend && api.menu && id) {
              api.menu.delete(id).then(function () {
                if (itemRow) itemRow.remove();
                showToast('Menu item deleted');
              });
            } else {
              if (itemRow) itemRow.remove();
              showToast('Menu item removed');
            }
          });
        } else if (txt.includes('Add New Item')) {
          btn.addEventListener('click', function () {
            editingId = null;
            if (editorHeading) editorHeading.textContent = 'New Menu Item';
            const inputs = editor.querySelectorAll('input');
            if (inputs[0]) inputs[0].value = '';
            if (inputs[1]) inputs[1].value = '';
            showToast('Ready to add a new menu item');
          });
        }
      });
    }

    if (hasLiveBackend && api.menu) {
      api.menu.list().then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data)) return bindListButtons();
        const headerRow = listCard.firstElementChild;
        const grouped = new Map();
        res.data.forEach(function (item) {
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
            return '<div data-menu-id="' + it.id + '" data-category="' + escapeHtml(cat) + '" style="padding:12px 14px;' + borderStyle + 'display:flex;justify-content:space-between;align-items:center;">' +
              '<div><div><strong class="mono" style="color:var(--primary);">#' + it.displayOrder + '</strong> &nbsp;<strong>' + escapeHtml(it.name) + '</strong> ' +
              '<span class="pill pill-info" style="padding:2px 8px;font-size:11px;">' + escapeHtml(it.kdsStationId || 'kitchen') + ' KDS</span></div>' +
              '<div style="font-size:12.5px;color:var(--text-sec);margin-top:2px;">' + escapeHtml(vDesc) + '</div></div>' +
              '<div style="display:flex;gap:6px;"><button class="btn btn-sm btn-outline">Edit</button><button class="btn btn-sm btn-outline" style="color:var(--danger);">Delete</button></div></div>';
          }).join('');
          return '<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:10px;overflow:hidden;">' +
            '<div style="background:var(--surface-subtle);padding:10px 14px;font-weight:700;border-bottom:1px solid var(--border);">' + escapeHtml(cat) + '</div>' +
            rowsHtml + '</div>';
        }).join('');
        listCard.innerHTML = '';
        if (headerRow) listCard.appendChild(headerRow);
        listCard.insertAdjacentHTML('beforeend', blocksHtml);
        bindListButtons();
      }).catch(bindListButtons);
    } else {
      bindListButtons();
    }

    editor.querySelectorAll('button').forEach(function (btn) {
      const txt = btn.textContent.trim();
      if (txt === 'Save Menu Item') {
        btn.addEventListener('click', function () {
          const inputs = editor.querySelectorAll('input');
          const select = editor.querySelector('select');
          const name = inputs[0] ? inputs[0].value.trim() : '';
          const displayOrder = inputs[1] ? Number(inputs[1].value) : 1;
          const category = inputs[2] ? inputs[2].value.trim() : 'General';
          const vName = inputs[3] ? inputs[3].value.trim() : 'Regular';
          const vPrice = inputs[4] ? Number(inputs[4].value) : 0;
          if (!hasLiveBackend || !api.menu) {
            showToast('Menu item saved');
            return;
          }
          api.menu.save({
            id: editingId,
            name: name,
            displayOrder: displayOrder,
            category: category,
            kdsStationId: select ? select.value.toLowerCase() : 'kitchen',
            variants: [{ name: vName || 'Regular', price: vPrice }]
          }).then(function (res) {
            if (res && res.ok) {
              showToast('Menu item saved to billium store');
              setTimeout(function () { window.location.reload(); }, 450);
            } else {
              showToast((res && res.error && res.error.message) || 'Validation error');
            }
          });
        });
      } else if (txt === 'Cancel') {
        btn.addEventListener('click', function () {
          showToast('Edit cancelled');
        });
      }
    });
  }

  // 07. Transaction History
  function initHistoryPage() {
    const dateInput = document.querySelector('.content input[type="date"]');
    const searchInput = document.querySelector('.content input[type="text"]');
    const paySelect = document.querySelector('.content select');
    const tbody = document.querySelector('.content tbody');

    function bindRowButtons() {
      document.querySelectorAll('.content button').forEach(function (btn) {
        const txt = btn.textContent.trim();
        if (txt === 'Delete') {
          btn.addEventListener('click', function () {
            const tr = btn.closest('tr');
            const id = tr && tr.dataset.txId ? Number(tr.dataset.txId) : null;
            if (hasLiveBackend && api.transactions && id) {
              api.transactions.delete(id).then(function () {
                if (tr) tr.remove();
                showToast('Receipt deleted from billium store');
              });
            } else {
              if (tr) tr.remove();
              showToast('Receipt deleted from history');
            }
          });
        } else if (txt.includes('Export')) {
          btn.addEventListener('click', function () {
            if (hasLiveBackend && api.export) {
              const format = txt.includes('Excel') ? 'excel' : 'pdf';
              api.export.transactions({ dir: 'D:\\BilliumExports', format: format }).then(function (res) {
                showToast('Exported: ' + (res && res.data ? res.data.filePath : txt));
              });
            } else {
              showToast(txt + ' saved to D:\\BilliumExports\\');
            }
          });
        }
      });
    }

    function loadTransactions() {
      if (!hasLiveBackend || !api.transactions || !tbody) return;
      api.transactions.query({
        search: searchInput ? searchInput.value : '',
        paymentType: paySelect ? paySelect.value : 'All'
      }).then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const rows = res.data.items || [];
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
            '<td style="text-align:right;"><button class="btn btn-sm btn-soft js-view-tx">View Receipt</button> <button class="btn btn-sm btn-outline" style="color:var(--danger);">Delete</button></td>' +
            '</tr>';
        }).join('');
        tbody.querySelectorAll('.js-view-tx').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const tr = btn.closest('tr');
            navigateTo('receipt', '?txId=' + encodeURIComponent(tr ? tr.dataset.txId : ''));
          });
        });
        bindRowButtons();
      }).catch(bindRowButtons);
    }

    if (hasLiveBackend && api.transactions) {
      loadTransactions();
      if (searchInput) searchInput.addEventListener('input', loadTransactions);
      if (paySelect) paySelect.addEventListener('change', loadTransactions);
      if (dateInput) dateInput.addEventListener('change', loadTransactions);
    } else {
      const rows = Array.from(document.querySelectorAll('.content tbody tr'));
      function filterStatic() {
        const q = (searchInput ? searchInput.value : '').trim().toLowerCase();
        const pay = (paySelect ? paySelect.value : 'All Payments').toLowerCase();
        rows.forEach(function (tr) {
          const text = tr.textContent.toLowerCase();
          tr.style.display = (!q || text.includes(q)) && (pay.includes('all') || text.includes(pay)) ? '' : 'none';
        });
      }
      if (searchInput) searchInput.addEventListener('input', filterStatic);
      if (paySelect) paySelect.addEventListener('change', filterStatic);
      bindRowButtons();
    }
  }

  // 08. Sales Report & Export
  function initReportPage() {
    if (hasLiveBackend && api.analytics) {
      api.analytics.salesReport().then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const revEl = document.querySelector('.content div[style*="background:#eff6ff"] .tabular');
        const qtyEl = document.querySelector('.content div[style*="background:#f0fdf4"] .tabular');
        const tbody = document.querySelector('.content table tbody');
        if (revEl) revEl.textContent = formatRupees(res.data.totalRevenue);
        if (qtyEl) qtyEl.textContent = String(res.data.totalItemsSold);
        if (tbody && Array.isArray(res.data.items) && res.data.items.length > 0) {
          tbody.innerHTML = res.data.items.map(function (it) {
            return '<tr><td>' + escapeHtml(it.label) + '</td><td class="tabular" style="text-align:right;font-weight:700;">' + it.qty + '</td><td class="tabular" style="text-align:right;">' + formatRupees(it.revenue) + '</td></tr>';
          }).join('');
        }
      }).catch(function () {});
    }

    document.querySelectorAll('.content button').forEach(function (btn) {
      const txt = btn.textContent.trim();
      if (txt.includes('Export')) {
        btn.addEventListener('click', function () {
          if (hasLiveBackend && api.export) {
            const format = txt.includes('CSV') ? 'csv' : 'pdf';
            api.export.salesReport({ dir: 'D:\\BilliumExports', format: format }).then(function (res) {
              showToast('Exported: ' + (res && res.data ? res.data.filePath : txt));
            });
          } else {
            showToast(txt + ' saved to D:\\BilliumExports\\');
          }
        });
      }
    });
  }

  // 09. Settings, Printer & Backup
  function initSettingsPage() {
    const inputs = document.querySelectorAll('.content input');
    const selects = document.querySelectorAll('.content select');

    if (hasLiveBackend && api.settings) {
      api.settings.get().then(function (res) {
        if (!res || !res.ok || !res.data) return;
        const s = res.data;
        if (inputs[0] && s.shopName) inputs[0].value = s.shopName;
        if (inputs[1] && s.shopContact) inputs[1].value = s.shopContact;
        if (inputs[2] && s.gstNumber) inputs[2].value = s.gstNumber;
        if (inputs[3] && s.shopAddress) inputs[3].value = s.shopAddress;
        if (inputs[4] && s.storageDir) inputs[4].value = s.storageDir;
      }).catch(function () {});
    }

    document.querySelectorAll('.content button:not([data-route])').forEach(function (btn) {
      const txt = btn.textContent.trim();
      btn.addEventListener('click', function () {
        if (!hasLiveBackend) {
          showToast(txt + ' completed');
          return;
        }
        if (txt === 'Save Settings' && api.settings) {
          api.settings.save({
            shopName: inputs[0] ? inputs[0].value : 'Sunrise Cafe',
            shopContact: inputs[1] ? inputs[1].value : '',
            gstNumber: inputs[2] ? inputs[2].value : '',
            shopAddress: inputs[3] ? inputs[3].value : '',
            storageDir: inputs[4] ? inputs[4].value : '',
            printerName: selects[0] ? selects[0].value : '',
            paperWidth: selects[1] ? selects[1].value : '80mm'
          }).then(function () { showToast('Settings saved to billium backend'); });
        } else if (txt === 'Run Test Print' && api.printer) {
          api.printer.testPrint().then(function () { showToast('Test print dispatched'); });
        } else if (txt === 'Browse' && api.export) {
          api.export.pickDirectory().then(function (res) {
            if (res && res.ok && res.data && inputs[4]) inputs[4].value = res.data;
            showToast('Storage directory updated');
          });
        } else if (txt.includes('Backup Data') && api.backup) {
          api.backup.create('json').then(function (res) {
            showToast('Backup saved: ' + (res && res.data ? res.data.filePath : 'done'));
          });
        } else if (txt.includes('Restore Backup') && api.backup) {
          api.backup.restore().then(function () { showToast('Backup restored'); });
        } else {
          showToast(txt + ' completed');
        }
      });
    });
  }

  // 10. Help & Diagnostics
  function initHelpPage() {
    document.querySelectorAll('.content button:not([data-route])').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (hasLiveBackend && api.diagnostics) {
          api.diagnostics.exportSupportBundle().then(function () {
            showToast('Support bundle exported via billium diagnostics');
          });
        } else {
          showToast('Support bundle exported to D:\\BilliumExports\\');
        }
      });
    });
  }

  // 11. Kitchen Display System (KDS)
  function initKdsPage() {
    const tabs = Array.from(document.querySelectorAll('.station-tab'));
    const grid = document.querySelector('.ticket-grid');

    function wireTickets() {
      const tickets = Array.from(document.querySelectorAll('.ticket'));
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          tabs.forEach(function (t) { t.classList.remove('active'); });
          tab.classList.add('active');
          const label = tab.textContent.toLowerCase();
          tickets.forEach(function (card) {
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
            if (txt === 'Acknowledge & Start') {
              card.className = 'ticket warning';
              if (badge) { badge.className = 'pill pill-demo tabular'; badge.textContent = 'PREPARING 00:01'; }
              btn.className = 'btn btn-success';
              btn.textContent = 'Mark Ready';
              if (hasLiveBackend && api.kds && ticketId) api.kds.updateStatus(ticketId, 'preparing');
              showToast('Ticket started in kitchen');
            } else if (txt === 'Mark Ready') {
              card.className = 'ticket ready';
              if (badge) { badge.className = 'pill pill-ok tabular'; badge.textContent = 'READY NOW'; }
              btn.className = 'btn btn-outline';
              btn.style.cssText = 'flex:1;background:#1e293b;color:#fff;border-color:#334155;';
              btn.textContent = 'Mark Served';
              if (hasLiveBackend && api.kds && ticketId) api.kds.updateStatus(ticketId, 'ready');
              showToast('Ticket marked READY');
            } else if (txt === 'Mark Served') {
              card.style.opacity = '0.45';
              if (hasLiveBackend && api.kds && ticketId) api.kds.updateStatus(ticketId, 'served');
              showToast('Ticket marked SERVED');
            } else if (txt === 'Reprint') {
              if (hasLiveBackend && api.kds && ticketId) api.kds.reprintTicket(ticketId);
              showToast('Reprinting kitchen ticket…');
            }
          });
        });
      });
    }

    if (hasLiveBackend && api.kds && grid) {
      api.kds.listTickets('all').then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.data) || res.data.length === 0) return wireTickets();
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
      }).catch(wireTickets);
    } else {
      wireTickets();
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
    const switchToSignup = document.getElementById('switch-to-signup');
    const switchToLogin = document.getElementById('switch-to-login');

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
            connPill.className = 'pill pill-ok';
            connPill.textContent = 'Connected to Billium Backend';
          }
          if (res.data && res.data.license && res.data.license.expired && subPanel) {
            subPanel.classList.remove('hidden');
          }
        } else if (connPill) {
          connPill.className = 'pill pill-danger';
          connPill.textContent = 'Backend Disconnected (run: cd billium && npm run web)';
        }
      });
    } else if (connPill) {
      connPill.className = 'pill pill-danger';
      connPill.textContent = 'Backend API Unavailable';
    }

    function wireSubscribeButtons() {
      if (!subPanel) return;
      subPanel.querySelectorAll('[data-subscribe-plan]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!api || !api.license || !api.license.subscribe) {
            setStatus('err', 'Backend server required to activate subscription.');
            return;
          }
          api.license.subscribe({ plan: btn.dataset.subscribePlan }).then(function (res) {
            if (!res || !res.ok) {
              setStatus('err', (res && res.error && res.error.message) || 'Subscription failed.');
              return;
            }
            setStatus('ok', 'Subscription activated! Redirecting…');
            setTimeout(function () { navigateTo(nextRoute); }, 550);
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
          setStatus('err', 'Your 5-day free trial has expired. Please buy a subscription below to continue.');
          if (subPanel) subPanel.classList.remove('hidden');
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
