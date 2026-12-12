// Minutes → « 8h34 » (ou « — » si vide).
export function fmtMin(min) {
  if (min == null || Number.isNaN(min)) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}
