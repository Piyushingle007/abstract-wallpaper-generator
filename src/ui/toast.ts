let toastTimer: number | undefined;
let toastEl: HTMLDivElement | null = null;

export function showToast(message: string, variant: 'info' | 'success' | 'error' = 'info'): void {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast-banner';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }

  toastEl.textContent = message;
  toastEl.dataset.variant = variant;
  toastEl.classList.add('is-visible');

  if (toastTimer !== undefined) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastEl?.classList.remove('is-visible');
  }, 2600);
}
