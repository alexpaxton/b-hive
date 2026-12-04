import { registerSW } from 'virtual:pwa-register';

/** True when reloading now could lose what the user typed. */
function hasUnsavedInput(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return true;
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input, textarea',
  );
  return Array.from(fields).some((field) => field.value.trim() !== '');
}

/**
 * Loads a new app version without asking.
 * Waits while a text field has focus or content, so a deploy never wipes typed text.
 */
export function startAutoUpdate(): void {
  let waiting = false;
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true;
      tryUpdate();
    },
  });

  function tryUpdate() {
    if (!waiting || hasUnsavedInput()) return;
    waiting = false;
    void updateSW(true);
  }

  // Try again when the user leaves a field or comes back to the app.
  document.addEventListener('focusout', () => {
    setTimeout(tryUpdate, 0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tryUpdate();
  });
}
