export function renderNavSidebar(activeRoute) {
  const routes = [
    ['welcome', '01 Welcome / License'],
    ['dashboard', '02 Dashboard'],
    ['pos', '03 POS Billing'],
    ['held-orders', '04 Held Orders'],
    ['receipt', '05 Receipt Preview'],
    ['menu', '06 Menu'],
    ['history', '07 History'],
    ['report', '08 Report'],
    ['settings', '09 Settings'],
    ['help', '10 Help & Diagnostics']
  ];
  return `
    <aside class="wf-sidebar">
      <strong style="padding:4px 6px 10px;display:block;">Billium Scaffold</strong>
      ${routes.map(([id, label]) => `
        <button class="wf-nav-btn ${activeRoute === id ? 'active' : ''}" data-route="${id}">${label}</button>
      `).join('')}
      <hr style="border-color:#334155;width:100%;margin:8px 0;">
      <button class="wf-nav-btn" data-action="open-kds">11 Open KDS Window</button>
    </aside>
  `;
}
