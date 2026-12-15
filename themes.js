// Palettes reprises de Mon dashboard.
export const DARK = {
  'Ardoise': { bg: '#1f252c', card: '#2a333c', line: '#3a4550', text: '#effbff', muted: '#a9b7c2', accent: '#6ee2ff' },
  'Minuit': { bg: '#0d1117', card: '#161b22', line: '#30363d', text: '#e6edf3', muted: '#8b949e', accent: '#58a6ff' },
  'Nord': { bg: '#2e3440', card: '#3b4252', line: '#4c566a', text: '#eceff4', muted: '#b4bdcc', accent: '#88c0d0' },
  'Dracula': { bg: '#282a36', card: '#343746', line: '#4a4d63', text: '#f8f8f2', muted: '#a4a8c4', accent: '#bd93f9' },
  'Forêt': { bg: '#1b2420', card: '#24302a', line: '#36463d', text: '#e8f3ec', muted: '#9db3a5', accent: '#7ddc9b' },
  'Café': { bg: '#221d1a', card: '#2e2723', line: '#463c35', text: '#f5ede6', muted: '#b3a499', accent: '#f0a35e' }
};
export const LIGHT = {
  'Clair': { bg: '#eef1f5', card: '#ffffff', line: '#dbe1e8', text: '#1c2530', muted: '#5f6d7a', accent: '#0a84c6' },
  'Papier': { bg: '#f2ede4', card: '#fffdf8', line: '#e0d6c4', text: '#2d261e', muted: '#6f6455', accent: '#b5651d' },
  'Nord clair': { bg: '#e5e9f0', card: '#ffffff', line: '#d3d9e3', text: '#2e3440', muted: '#586479', accent: '#5e81ac' },
  'Menthe': { bg: '#eaf3ee', card: '#ffffff', line: '#d3e3d9', text: '#1d2b24', muted: '#586c61', accent: '#16915a' }
};

const vars = (p, light) => `color-scheme:${light ? 'light' : 'dark'};--bg:${p.bg};--card:${p.card};--line:${p.line};--text:${p.text};--muted:${p.muted};--accent:${p.accent};`
  + (light ? '--on:#fff;--ok:#15924a;--warn:#a85a00;--bad:#c62828;--d:none;--l:block' : '--on:#0d1b22;--ok:#4ade80;--warn:#fbbf24;--bad:#f87171;--d:block;--l:none');

// Le mode vient de data-mode sur <html> : auto (suit l'appareil), sombre ou clair.
export function themeCss(s) {
  const d = vars(DARK[s.dark] || DARK.Ardoise, false), l = vars(LIGHT[s.light] || LIGHT.Clair, true);
  return `:root{${d}}@media(prefers-color-scheme:light){:root[data-mode=auto]{${l}}}:root[data-mode=clair]{${l}}`;
}
