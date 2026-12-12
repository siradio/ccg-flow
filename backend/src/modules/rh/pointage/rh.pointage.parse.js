// Nettoyage + parsing de l'export de pointeuse (badgeuse).
// Le fichier alterne 1 ligne de données et 1 ligne de bruit (« Check-in Time: … Check-out
// Time: … Attended: … minutes ») qui répète la précédente : on ne garde que les lignes de
// données (celles dont la 1re colonne est un identifiant numérique « Person ID »).
//
// Aucune dépendance : les valeurs du fichier ne contiennent pas de virgule entre guillemets
// (le libellé « HEURE DE TRAVAIL(08:00:00-17:00:00) » n'a pas de virgule), un split simple suffit.

const stripBom = (s) => (s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

function splitCsvLine(line) {
  return line.split(',').map((c) => c.trim());
}

// « 514 min » / « 0 min » → 514 ; vide/invalid → null.
function toMin(s) {
  if (s == null) return null;
  const m = String(s).replace(/min/i, '').trim();
  if (m === '' || m === '-') return null;
  const n = parseInt(m, 10);
  return Number.isFinite(n) ? n : null;
}

// « 07:04:45 » → « 07:04:45 » ; « - » / « Absence » / vide → null.
function toTime(s) {
  const v = (s || '').trim();
  if (!v || v === '-' || /absence/i.test(v)) return null;
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(v) ? v : null;
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '').trim());

function parse(csvText) {
  const text = stripBom(String(csvText || ''));
  const lines = text.split(/\r?\n/);
  if (!lines.length) return { records: [], meta: emptyMeta(), errors: ['Fichier vide.'] };

  const header = splitCsvLine(lines[0]);
  const idx = {};
  header.forEach((h, i) => { idx[h.trim().toLowerCase()] = i; });
  const col = (r, name) => { const i = idx[name.toLowerCase()]; return i != null && i < r.length ? r[i] : ''; };

  // Garde-fou : le fichier doit bien venir de la pointeuse (colonnes attendues).
  const required = ['person id', 'date', 'check-in', 'check-out'];
  const missing = required.filter((k) => idx[k] == null);
  if (missing.length) {
    return { records: [], meta: emptyMeta(), errors: [`Colonnes manquantes : ${missing.join(', ')}. Format de pointeuse non reconnu.`] };
  }

  const records = [];
  let noise = 0;
  const badges = new Map();
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || !raw.trim()) continue;
    const r = splitCsvLine(raw);
    const first = (r[0] || '').trim();
    if (!/^\d+$/.test(first)) { noise++; continue; } // ligne de bruit ou inattendue

    const badge = first;
    const nom = col(r, 'name');
    const dep = (col(r, 'department') || '').trim();
    const date_jour = col(r, 'date').trim();
    if (!isDate(date_jour)) { noise++; continue; }
    const check_in = toTime(col(r, 'check-in'));
    const check_out = toTime(col(r, 'check-out'));
    const statut = (check_in && !check_out) || (!check_in && check_out) ? 'incomplet' : 'ok';

    if (!badges.has(badge)) badges.set(badge, nom);
    records.push({
      badge_pointeuse: badge,
      nom_pointeuse: nom || null,
      departement: dep || null,
      date_jour,
      check_in,
      check_out,
      attended_min: toMin(col(r, 'attended')),
      worked_min: toMin(col(r, 'worked')),
      break_min: toMin(col(r, 'break')),
      late_min: toMin(col(r, 'late')),
      early_min: toMin(col(r, 'early leave')),
      statut,
      source_ligne: raw,
    });
  }

  const dates = records.map((x) => x.date_jour).sort();
  const meta = {
    nb_lignes: records.length,
    nb_bruit: noise,
    nb_incomplets: records.filter((x) => x.statut === 'incomplet').length,
    periode_debut: dates[0] || null,
    periode_fin: dates[dates.length - 1] || null,
    badges: [...badges.entries()].map(([badge, nom]) => ({ badge, nom })),
  };
  return { records, meta, errors: [] };
}

function emptyMeta() {
  return { nb_lignes: 0, nb_bruit: 0, nb_incomplets: 0, periode_debut: null, periode_fin: null, badges: [] };
}

module.exports = { parse, toMin, toTime };
