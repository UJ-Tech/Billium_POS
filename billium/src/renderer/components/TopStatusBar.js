export function renderTopStatusBar({ title, shopName, licenseMode }) {
  return `
    <header class="wf-topbar">
      <div>
        <strong>${shopName || 'Sunrise Cafe'}</strong>
        <span style="color:#64748b;margin-left:10px;">${title}</span>
      </div>
      <div>
        <span style="font-size:12px;padding:4px 10px;border:1px solid #94a3b8;border-radius:999px;">
          Mode: ${licenseMode || 'demo'}
        </span>
      </div>
    </header>
  `;
}
