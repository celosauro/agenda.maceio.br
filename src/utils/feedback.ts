const FEEDBACK_EVENT = 'app:feedback';

/** Abre o modal global de feedback (o <FeedbackWidget /> escuta este evento). */
export function openFeedback(): void {
  window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

export { FEEDBACK_EVENT };
