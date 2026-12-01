const TOAST_EVENT = 'app:toast';

export interface ToastDetail {
  message: string;
}

/** Dispara um toast global (o <ToastHost /> escuta este evento). */
export function showToast(message: string): void {
  window.dispatchEvent(
    new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message } }),
  );
}

export { TOAST_EVENT };
