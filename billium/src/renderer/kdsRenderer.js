/* FE-11: Dedicated Kitchen Display System (KDS) Window Controller */
import { showToast } from './components/index.js';
import * as kdsScreen from './screens/kds.js';

const root = document.getElementById('kds-app');

function render() {
  root.innerHTML = `
    <div style="padding:20px;background:#0b1120;min-height:100vh;color:#f8fafc;">
      <h2 style="margin-top:0;">${kdsScreen.title}</h2>
      ${kdsScreen.render()}
    </div>
  `;
}

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn) showToast(`KDS placeholder action: ${btn.dataset.action}`);
});

if (window.billiumAPI?.kds?.onTicketUpdated) {
  window.billiumAPI.kds.onTicketUpdated(() => render());
}

render();
