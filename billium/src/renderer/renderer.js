/* FE-01: App Shell, Router & Placeholder Action Dispatcher */
import { renderScreenScaffold, showToast } from './components/index.js';
import * as welcome from './screens/welcome.js';
import * as dashboard from './screens/dashboard.js';
import * as pos from './screens/pos.js';
import * as heldOrders from './screens/heldOrders.js';
import * as receipt from './screens/receipt.js';
import * as menu from './screens/menu.js';
import * as history from './screens/history.js';
import * as report from './screens/report.js';
import * as settings from './screens/settings.js';
import * as help from './screens/help.js';

const ROUTES = {
  welcome,
  dashboard,
  pos,
  'held-orders': heldOrders,
  receipt,
  menu,
  history,
  report,
  settings,
  help
};

const appEl = document.getElementById('app');
let currentRoute = 'pos';
let shellMeta = { shopName: 'Sunrise Cafe', licenseMode: 'demo' };

function renderRoute(routeName) {
  const mod = ROUTES[routeName] || ROUTES.pos;
  currentRoute = ROUTES[routeName] ? routeName : 'pos';
  appEl.innerHTML = renderScreenScaffold({
    route: currentRoute,
    title: mod.title,
    shopName: shellMeta.shopName,
    licenseMode: shellMeta.licenseMode,
    bodyHtml: mod.render()
  });
}

appEl.addEventListener('click', async (e) => {
  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn) {
    renderRoute(routeBtn.dataset.route);
    return;
  }
  const actionBtn = e.target.closest('[data-action]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'open-kds') {
      await window.billiumAPI.kds.openWindow();
      showToast('Requested KDS window via window.billiumAPI.kds.openWindow()');
    } else {
      showToast(`Placeholder action triggered: ${action}`);
    }
  }
});

async function bootstrap() {
  const [settingsRes, licenseRes] = await Promise.all([
    window.billiumAPI.settings.get(),
    window.billiumAPI.license.getStatus()
  ]);
  if (settingsRes.ok && settingsRes.data) shellMeta.shopName = settingsRes.data.shopName;
  if (licenseRes.ok && licenseRes.data) shellMeta.licenseMode = licenseRes.data.mode;
  renderRoute(currentRoute);
}

bootstrap();
