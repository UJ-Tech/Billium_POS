(function () {
  const SCREENS = [
    { id: 'welcome', num: '01', title: 'Welcome & Activation', folder: '01_welcome_activation' },
    { id: 'dashboard', num: '02', title: 'Dashboard Overview', folder: '02_dashboard_overview' },
    { id: 'pos', num: '03', title: 'POS Order Entry', folder: '03_pos_order_entry' },
    { id: 'held-orders', num: '04', title: 'Held Orders Recall', folder: '04_held_orders_recall' },
    { id: 'receipt', num: '05', title: 'Receipt Preview & Print', folder: '05_receipt_preview_print' },
    { id: 'menu', num: '06', title: 'Menu Management', folder: '06_menu_management' },
    { id: 'history', num: '07', title: 'Transaction History', folder: '07_transaction_history' },
    { id: 'report', num: '08', title: 'Sales Report & Export', folder: '08_sales_report_export' },
    { id: 'settings', num: '09', title: 'Settings & Printer', folder: '09_settings_printer_backup' },
    { id: 'help', num: '10', title: 'Help & Diagnostics', folder: '10_help_about_diagnostics' },
    { id: 'kds', num: '11', title: 'Kitchen Display (KDS)', folder: '11_kds_kitchen_display' },
    { id: 'auth', num: '12', title: 'Login & Sign Up', folder: 'auth' }
  ];

  const navEl = document.getElementById('screen-nav');
  const frameEl = document.getElementById('screen-frame');
  const shellEl = document.getElementById('desktop-frame-shell');
  const viewportEl = document.getElementById('stage-viewport');
  const titleEl = document.getElementById('stage-title');
  const folderEl = document.getElementById('stage-folder');
  const rawLinkEl = document.getElementById('open-raw-link');
  const pngLinkEl = document.getElementById('open-png-link');
  const fitBtn = document.getElementById('fit-toggle-btn');
  const toastEl = document.getElementById('proto-toast');

  let fitToWindow = true;
  let toastTimer = null;
  let currentScreenId = null;
  let previousScreenId = 'dashboard';

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function updateScale() {
    if (!fitToWindow) {
      shellEl.style.transform = 'scale(1)';
      fitBtn.textContent = 'Actual Size (1366×768)';
      return;
    }
    fitBtn.textContent = 'Fit to Window';
    const vw = viewportEl.clientWidth - 36;
    const vh = viewportEl.clientHeight - 36;
    const scale = Math.min(1, vw / 1366, vh / 768);
    shellEl.style.transform = `scale(${scale.toFixed(4)})`;
  }

  function renderNav(activeId) {
    navEl.innerHTML = SCREENS.map(s => `
      <button class="proto-nav-btn ${s.id === activeId ? 'active' : ''}" data-screen="${s.id}">
        <span class="proto-num">${s.num}</span>
        <span>${s.title}</span>
      </button>
    `).join('');
  }

  function bindFrameInteractions(doc, screenId) {
    doc.addEventListener('click', (e) => {
      if (screenId === 'auth' && e.target.closest('#auth-close-btn')) {
        e.preventDefault();
        loadScreen(previousScreenId || 'dashboard');
        return;
      }
      const routeBtn = e.target.closest('[data-route]');
      if (routeBtn) {
        e.preventDefault();
        loadScreen(routeBtn.dataset.route);
        return;
      }
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.preventDefault();
        showToast(`Prototype action: ${actionBtn.dataset.action}`);
      }
    });
  }

  function loadScreen(screenId) {
    const screen = SCREENS.find(s => s.id === screenId) || SCREENS[2];
    if (currentScreenId && currentScreenId !== screen.id) {
      previousScreenId = currentScreenId;
    }
    currentScreenId = screen.id;
    renderNav(screen.id);
    titleEl.textContent = `${screen.num} — ${screen.title}`;
    folderEl.textContent = screen.folder;
    rawLinkEl.href = `../${screen.folder}/code.html`;
    pngLinkEl.href = `../${screen.folder}/screen.png`;
    window.location.hash = screen.id;

    const frames = window.BILLIUM_FRAMES || {};
    if (frames[screen.id]) {
      frameEl.onload = () => {
        try {
          if (frameEl.contentDocument) bindFrameInteractions(frameEl.contentDocument, screen.id);
        } catch (_) {}
      };
      frameEl.srcdoc = frames[screen.id];
    } else {
      frameEl.src = `../${screen.folder}/code.html`;
    }
  }

  navEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-screen]');
    if (btn) loadScreen(btn.dataset.screen);
  });

  fitBtn.addEventListener('click', () => {
    fitToWindow = !fitToWindow;
    updateScale();
  });

  window.addEventListener('resize', updateScale);
  window.addEventListener('hashchange', () => {
    const id = window.location.hash.replace('#', '');
    if (id) loadScreen(id);
  });

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'billium:route' && e.data.route) {
      loadScreen(e.data.route);
    } else if (e.data && e.data.type === 'billium:back') {
      loadScreen(previousScreenId || 'dashboard');
    }
  });

  const initial = window.location.hash.replace('#', '') || 'pos';
  loadScreen(initial);
  updateScale();
})();
