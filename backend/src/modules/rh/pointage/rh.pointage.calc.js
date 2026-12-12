// Calcul des « heures retenues » (valeur de paie) à partir des pointages bruts.
// Base = l'amplitude check-in → check-out, de laquelle on déduit la pause, que l'on plafonne
// à la durée de poste puis que l'on arrondit — selon les paramètres RH (rh_pointage_params).

const DEFAULTS = { pause_min: 60, duree_poste_min: 480, tolerance_retard_min: 0, arrondi_min: 0 };

// « 07:04:45 » → minutes depuis minuit (null si vide/invalide).
function timeToMin(t) {
  if (!t) return null;
  const m = String(t).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function roundTo(v, step) {
  if (!step || step <= 0) return v;
  return Math.round(v / step) * step;
}

// Renvoie les minutes retenues, ou null si l'amplitude n'est pas calculable (pointage incomplet).
function computeRetenues({ check_in, check_out }, params = {}) {
  const p = { ...DEFAULTS, ...params };
  const a = timeToMin(check_in);
  let b = timeToMin(check_out);
  if (a == null || b == null) return null;
  if (b < a) b += 24 * 60;                 // passage de minuit
  let min = b - a;
  min = Math.max(0, min - (p.pause_min || 0));
  if (p.duree_poste_min && p.duree_poste_min > 0) min = Math.min(min, p.duree_poste_min);
  min = roundTo(min, p.arrondi_min);
  return Math.max(0, Math.round(min));
}

module.exports = { computeRetenues, timeToMin, DEFAULTS };
