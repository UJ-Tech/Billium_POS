import { renderNavSidebar } from './NavSidebar.js';
import { renderTopStatusBar } from './TopStatusBar.js';

export function renderScreenScaffold({ route, title, shopName, licenseMode, bodyHtml }) {
  return `
    <div class="wf-shell">
      ${renderNavSidebar(route)}
      <div class="wf-main">
        ${renderTopStatusBar({ title, shopName, licenseMode })}
        <main class="wf-content">
          <h2 style="margin-top:0;">${title}</h2>
          ${bodyHtml}
        </main>
      </div>
    </div>
  `;
}
