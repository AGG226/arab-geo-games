// A button that is on (amber) or off, for the row under the answer box.
//
//   const lock = createToggleButton({ text: () => t('lockGlobe'), onChange: (on) => ... });
//   hud.addButton(lock.element);   lock.relabel()

/**
 * @param {object} o
 * @param {(on: boolean) => string} o.text
 * @param {(on: boolean) => string} [o.icon]   SVG shown before the text
 * @param {(on: boolean) => void} o.onChange
 */
export function createToggleButton({ text, icon = () => '', onChange }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn toggle-btn';
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the answer box
  let on = false;
  const label = () => {
    button.innerHTML = icon(on);
    button.append(text(on));
    button.setAttribute('aria-pressed', String(on));
  };
  button.addEventListener('click', () => {
    on = !on;
    label();
    onChange(on);
  });
  label();
  return { element: button, relabel: label };
}

const svg = (body) => `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/>${body}</svg>`;

/** A closed padlock when on, an open one when off. */
export const lockIcon = (on) => svg(on ? '<path d="M8 11V7a4 4 0 0 1 8 0v4"/>' : '<path d="M8 11V7a4 4 0 0 1 7.5-2"/>');
