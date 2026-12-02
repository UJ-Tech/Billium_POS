let toastTimer = null;

export function showToast(message) {
  let el = document.getElementById('wf-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wf-toast';
    el.className = 'wf-toast';
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
