/** Shared colours for the canvases (the CSS uses the same values). */
export const C = {
  green: '#3ddc84',
  greenDim: 'rgba(61,220,132,0.28)',
  red: '#ff4d6a',
  redDim: 'rgba(255,77,106,0.28)',
  player: '#ff3b3b',
  playerDark: '#a3111d',
  spike: '#ffb347',
  block: '#5b8cff',
  ink: '#f0efec',
  inkMuted: '#8d8fa3',
  surface: '#12131c',
  surface2: '#1b1d2a',
  grid: 'rgba(255,255,255,0.07)',
  fire: '#fff27a',
  // chart series (validated with the dataviz palette checker on #12131c)
  best: '#3987e5',
  avg: '#d95926',
  worst: '#199e70',
};

/** Stable per-network hue so a network keeps its colour everywhere. */
export function netColor(i, alpha = 1) {
  const h = (i * 137.508 + 200) % 360;
  return `hsla(${h.toFixed(0)}, 85%, 66%, ${alpha})`;
}
