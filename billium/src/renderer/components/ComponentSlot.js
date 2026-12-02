export function renderComponentSlot(name, description, actions = []) {
  const actionsHtml = actions.map(a => {
    if (a.route) {
      return `<button class="wf-action route" data-route="${a.route}">${a.label}</button>`;
    }
    return `<button class="wf-action" data-action="${a.action}">[ACTION] ${a.label} - placeholder</button>`;
  }).join('');

  return `
    <section class="wf-slot">
      <div class="wf-slot-label">[COMPONENT] ${name}</div>
      <div class="wf-slot-desc">${description}</div>
      <div>${actionsHtml}</div>
    </section>
  `;
}
