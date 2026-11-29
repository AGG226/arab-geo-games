// The "Subdivision borders" button of the cities games: shows or hides the lines of the
// provinces, governorates and so on. The map data is downloaded the first time it is
// switched on, and the choice is remembered on this device.
//
//   const toggle = createBordersToggle({ load, show });
//   hud.addButton(toggle.element);   toggle.relabel()

import { t } from '../i18n.js';

const STORAGE_KEY = 'subdivisionBorders';

/**
 * @param {object} o
 * @param {() => Promise} o.load          download the lines (called again if it failed)
 * @param {(data | null) => void} o.show  draw them, or hide them (null)
 * @param {() => void} [o.onError]        the download failed
 */
export function createBordersToggle({ load, show, onError = () => {} }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn toggle-btn';
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the answer box
  let on = false;
  let data = null;

  const label = () => {
    button.textContent = t('subdivisionBorders');
    button.setAttribute('aria-pressed', String(on));
  };

  async function set(wanted) {
    on = wanted;
    label();
    if (!on) { show(null); return; }
    button.disabled = !data;
    try {
      data ??= await load();
      if (on) show(data);
    } catch {
      on = false;
      label();
      onError();
    }
    button.disabled = false;
  }

  button.addEventListener('click', async () => {
    await set(!on);
    try { localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off'); } catch { /* blocked */ }
  });
  label();
  try { if (localStorage.getItem(STORAGE_KEY) === 'on') set(true); } catch { /* blocked */ }

  return { element: button, relabel: label };
}
