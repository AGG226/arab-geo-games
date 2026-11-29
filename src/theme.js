// Colours and sizes for the globe, in one place so they are easy to change.
// (Page colours for text, buttons, etc. live in src/styles.css.)

export const THEME = {
  background: '#000000',        // space and ocean
  rim: 'rgba(255, 255, 255, 0.14)', // faint outline of the globe, so its edge is visible on black
  landArab: '#5c5c5c',          // the 22 Arab countries
  landOther: '#353535',         // the rest of the world (darker, so the Arab world stands out)
  border: 'rgba(200, 200, 200, 0.55)',     // lines between countries
  subBorder: 'rgba(200, 200, 200, 0.35)',  // lines between subdivisions
  foundBorder: 'rgba(45, 25, 0, 0.8)',     // outline of coloured places (grey lines barely show on amber)
  found: '#F5B942',             // correct answers (amber)
  revealed: '#E5605A',          // answers shown after "give up" (coral)
  label: '#f2f2f2',
  labelHalo: 'rgba(0, 0, 0, 0.75)',
  borderWidth: 0.6,             // in CSS pixels
  subBorderWidth: 0.5,
  foundBorderWidth: 0.9,        // countries, and subdivisions when zoomed in
  foundSubBorderMinWidth: 0.35, // subdivisions when zoomed out (they are tiny there)
};
