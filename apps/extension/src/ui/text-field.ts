/**
 * Whether keys pressed on `target` belong to the text in it. A checkbox takes no text, so Esc, `/`
 * and Alt+← on one just ticked are for the page. One answer for everyone who listens for those
 * keys: were two to differ, an Esc would pass the one that should have taken it.
 */
export const isTextField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement &&
  ((target instanceof HTMLInputElement && target.type !== 'checkbox') ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable)
