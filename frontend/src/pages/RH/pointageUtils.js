// Minutes → « 8h34 » (ou « — » si vide).
export function fmtMin(min) {
  if (min == null || Number.isNaN(min)) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}

// Minutes brutes → « 82 min » (ou « — » si vide). Pour retard / départ anticipé / pause.
export function fmtMinRaw(min) {
  if (min == null || Number.isNaN(min)) return '—';
  return `${min} min`;
}
