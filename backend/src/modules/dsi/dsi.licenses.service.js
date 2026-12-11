// Module DSI — Gestion des licences : logique métier (liste filtrée, KPI/coûts, CRUD, import).
const { all, one, run } = require('../../db');
const { httpError } = require('../../utils/httpError');
const settings = require('../settings/settings.service');

// Taux de change € → FG (GNF), configurable (app_settings). null si non défini.
async function getFxRate() {
  const v = Number(await settings.getValue('dsi_licence_eur_gnf_rate', ''));
  return Number.isFinite(v) && v > 0 ? v : null;
}
async function setFxRate(rate) {
  await settings.setValue('dsi_licence_eur_gnf_rate', String(Number(rate) || 0));
  return getFxRate();
}

const BASE_SELECT = `
  SELECT l.id, l.display_name, l.upn, l.prenom, l.nom, l.license_type_id,
         l.date_expiration, l.statut, l.entity_id, l.observations,
         t.nom AS type_nom, t.editeur AS type_editeur, t.prix_unitaire_annuel, t.devise,
         e.code AS entity_code,
         (l.date_expiration IS NOT NULL AND l.date_expiration < CURRENT_DATE) AS expiree,
         CASE WHEN l.date_expiration IS NULL THEN NULL
              ELSE (l.date_expiration - CURRENT_DATE)::int END AS jours_restants
    FROM dsi_licenses l
    LEFT JOIN dsi_license_types t ON t.id = l.license_type_id
    LEFT JOIN entities e ON e.id = l.entity_id`;

// Déduit l'entité (id) à partir du domaine de l'e-mail. Renvoie null si inconnu.
async function entityIdFromUpn(upn) {
  const u = String(upn || '').toLowerCase();
  const code = u.endsWith('@ccggroupe.com') || u.includes('@ccggroupe.') ? 'CCG'
    : u.endsWith('@soguipal.com') || u.includes('@soguipal.') ? 'SOGUIPAL'
      : u.includes('@pbic.') ? 'PBIC' : null;
  if (!code) return null;
  const row = await one('SELECT id FROM entities WHERE code = $1', [code]);
  return row ? row.id : null;
}

async function listLicenses(filters = {}) {
  const parts = [];
  const params = [];
  const add = (frag, val) => { params.push(val); parts.push(frag.replace('$$', `$${params.length}`)); };
  if (filters.statut) add('l.statut = $$', filters.statut);
  if (filters.license_type_id) add('l.license_type_id = $$', Number(filters.license_type_id));
  if (filters.entity_id) add('l.entity_id = $$', Number(filters.entity_id));
  if (filters.expiring_days != null && filters.expiring_days !== '') {
    add("l.date_expiration IS NOT NULL AND l.date_expiration <= CURRENT_DATE + ($$::int)", Number(filters.expiring_days));
  }
  if (filters.q) {
    params.push(`%${String(filters.q).trim().toLowerCase()}%`);
    const i = params.length;
    parts.push(`(lower(l.display_name) LIKE $${i} OR lower(l.upn) LIKE $${i} OR lower(l.nom) LIKE $${i} OR lower(l.prenom) LIKE $${i})`);
  }
  const where = parts.length ? 'WHERE ' + parts.join(' AND ') : '';
  return all(`${BASE_SELECT} ${where} ORDER BY l.display_name NULLS LAST, l.upn`, params);
}

async function getLicense(id) {
  const row = await one(`${BASE_SELECT} WHERE l.id = $1`, [id]);
  if (!row) throw httpError(404, 'Licence introuvable.');
  return row;
}

// KPI / coûts. Le coût ne compte QUE les licences actives rattachées à un type ayant un prix.
async function getStats(filters = {}) {
  const s = await one(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE statut = 'actif')::int AS actives,
      COUNT(*) FILTER (WHERE statut <> 'actif')::int AS non_utilisees,
      COUNT(*) FILTER (WHERE statut = 'actif' AND date_expiration IS NOT NULL AND date_expiration < CURRENT_DATE)::int AS expirees,
      COUNT(*) FILTER (WHERE statut = 'actif' AND license_type_id IS NOT NULL
                         AND (SELECT prix_unitaire_annuel FROM dsi_license_types t WHERE t.id = l.license_type_id) IS NULL)::int AS sans_prix
      FROM dsi_licenses l`);
  const jours = Number(filters.alert_days) || 30;
  const aRenouveler = await one(`
    SELECT COUNT(*)::int AS n FROM dsi_licenses
     WHERE statut = 'actif' AND date_expiration IS NOT NULL
       AND date_expiration >= CURRENT_DATE AND date_expiration <= CURRENT_DATE + ($1::int)`, [jours]);
  // Coût : chaque type est libellé dans SA devise (GNF ou EUR). On somme séparément par devise, puis
  // on exprime le total dans LES DEUX devises à l'aide du taux € → FG (si défini).
  const rate = await getFxRate();
  const cout = await one(`
    SELECT COALESCE(SUM(t.prix_unitaire_annuel) FILTER (WHERE COALESCE(t.devise,'GNF') <> 'EUR'), 0)::numeric AS gnf,
           COALESCE(SUM(t.prix_unitaire_annuel) FILTER (WHERE t.devise = 'EUR'), 0)::numeric AS eur
      FROM dsi_licenses l JOIN dsi_license_types t ON t.id = l.license_type_id
     WHERE l.statut = 'actif'`);
  const gnfNative = Number(cout.gnf) || 0;
  const eurNative = Number(cout.eur) || 0;
  const coutAnnuelGnf = gnfNative + (rate ? eurNative * rate : 0);
  const coutAnnuelEur = eurNative + (rate ? gnfNative / rate : 0);
  // Ventilations exprimées en équivalent FG (EUR converti via le taux ; 0 si taux absent).
  const conv = `(t.prix_unitaire_annuel * CASE WHEN t.devise = 'EUR' THEN ${rate ? rate : 0} ELSE 1 END)`;
  const parEntite = await all(`
    SELECT COALESCE(e.code, '—') AS entity_code,
           COUNT(*) FILTER (WHERE l.statut = 'actif')::int AS actives,
           COALESCE(SUM(${conv}) FILTER (WHERE l.statut = 'actif'), 0)::numeric AS cout_annuel_gnf
      FROM dsi_licenses l
      LEFT JOIN entities e ON e.id = l.entity_id
      LEFT JOIN dsi_license_types t ON t.id = l.license_type_id
     GROUP BY e.code ORDER BY actives DESC`);
  const parType = await all(`
    SELECT COALESCE(t.nom, 'Sans licence') AS type_nom, t.prix_unitaire_annuel, t.devise,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE l.statut = 'actif')::int AS actives
      FROM dsi_licenses l
      LEFT JOIN dsi_license_types t ON t.id = l.license_type_id
     GROUP BY t.nom, t.prix_unitaire_annuel, t.devise ORDER BY total DESC`);
  return {
    ...s,
    a_renouveler: aRenouveler.n,
    jours_alerte: jours,
    eur_gnf_rate: rate,
    cout_annuel_gnf: Math.round(coutAnnuelGnf),
    cout_mensuel_gnf: Math.round(coutAnnuelGnf / 12),
    cout_annuel_eur: Math.round(coutAnnuelEur * 100) / 100,
    cout_mensuel_eur: Math.round((coutAnnuelEur / 12) * 100) / 100,
    par_entite: parEntite,
    par_type: parType,
  };
}

// Données du rapport PDF : KPI + expirations par mois (actives) + prochaines expirations.
async function getReportData() {
  const stats = await getStats({});
  const expByMonth = await all(`
    SELECT to_char(date_expiration, 'MM/YYYY') AS label, to_char(date_expiration, 'YYYY-MM') AS ym,
           COUNT(*)::int AS count
      FROM dsi_licenses
     WHERE statut = 'actif' AND date_expiration IS NOT NULL
     GROUP BY 1, 2 ORDER BY ym`);
  const upcoming = await all(`
    SELECT l.display_name, l.upn, to_char(l.date_expiration, 'DD/MM/YYYY') AS date_expiration,
           t.nom AS type_nom, e.code AS entity_code,
           (l.date_expiration - CURRENT_DATE)::int AS jours_restants
      FROM dsi_licenses l
      LEFT JOIN dsi_license_types t ON t.id = l.license_type_id
      LEFT JOIN entities e ON e.id = l.entity_id
     WHERE l.statut = 'actif' AND l.date_expiration IS NOT NULL
     ORDER BY l.date_expiration ASC LIMIT 40`);
  return { stats, expByMonth, upcoming };
}

const EDITABLE = ['display_name', 'upn', 'prenom', 'nom', 'license_type_id', 'date_expiration', 'statut', 'entity_id', 'observations'];

function cleanBody(b) {
  const out = {};
  for (const k of EDITABLE) {
    if (b[k] === undefined) continue;
    let v = b[k];
    if (v === '') v = null;
    if ((k === 'license_type_id' || k === 'entity_id') && v != null) v = Number(v) || null;
    out[k] = v;
  }
  return out;
}

async function createLicense(body, userId) {
  const b = cleanBody(body);
  if (!b.upn) throw httpError(400, "L'e-mail (UPN) est obligatoire.");
  if (b.entity_id == null) b.entity_id = await entityIdFromUpn(b.upn);
  const exists = await one('SELECT id FROM dsi_licenses WHERE lower(upn) = lower($1)', [b.upn]);
  if (exists) throw httpError(409, 'Une licence existe déjà pour cet e-mail (UPN).');
  const cols = Object.keys(b);
  const vals = cols.map(c => b[c]);
  cols.push('created_by', 'updated_by'); vals.push(userId, userId);
  const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
  const row = await one(`INSERT INTO dsi_licenses (${cols.join(', ')}) VALUES (${ph}) RETURNING id`, vals);
  return getLicense(row.id);
}

async function updateLicense(id, body, userId) {
  const existing = await one('SELECT id FROM dsi_licenses WHERE id = $1', [id]);
  if (!existing) throw httpError(404, 'Licence introuvable.');
  const b = cleanBody(body);
  if ('upn' in b && b.upn) {
    const dup = await one('SELECT id FROM dsi_licenses WHERE lower(upn) = lower($1) AND id <> $2', [b.upn, id]);
    if (dup) throw httpError(409, 'Une autre licence utilise déjà cet e-mail (UPN).');
  }
  const cols = Object.keys(b);
  if (cols.length === 0) return getLicense(id);
  const set = cols.map((c, i) => `${c} = $${i + 1}`);
  const vals = cols.map(c => b[c]);
  vals.push(userId); set.push(`updated_by = $${vals.length}`);
  set.push('updated_at = now()');
  vals.push(id);
  await run(`UPDATE dsi_licenses SET ${set.join(', ')} WHERE id = $${vals.length}`, vals);
  return getLicense(id);
}

async function deleteLicense(id) {
  const existing = await one('SELECT id FROM dsi_licenses WHERE id = $1', [id]);
  if (!existing) throw httpError(404, 'Licence introuvable.');
  await run('DELETE FROM dsi_licenses WHERE id = $1', [id]);
  return { ok: true };
}

// Import en masse : upsert par UPN. `rows` = [{ display_name, upn, prenom, nom, type, date_expiration, statut }].
// `type` = libellé exact d'un type existant (sinon licence sans type). Statut texte libre normalisé.
async function importRows(rows, userId) {
  if (!Array.isArray(rows) || rows.length === 0) throw httpError(400, 'Aucune ligne à importer.');
  const types = await all('SELECT id, lower(nom) AS n FROM dsi_license_types');
  const typeByName = Object.fromEntries(types.map(t => [t.n, t.id]));
  const normStatut = (v) => {
    const s = String(v || '').trim().toLowerCase();
    if (!s) return 'actif';
    if (s.startsWith('enc') || s.startsWith('act')) return 'actif';
    if (s.startsWith('des') || s.startsWith('déb') || s.startsWith('deb')) return 'desactive';
    if (s.startsWith('sus')) return 'suspendu';
    if (s.startsWith('rés') || s.startsWith('res')) return 'resilie';
    return 'actif';
  };
  let created = 0, updated = 0, skipped = 0;
  const errors = [];
  for (const r of rows) {
    const upn = String(r.upn || '').trim().toLowerCase();
    if (!upn) { skipped++; continue; }
    try {
      const typeLabel = String(r.type || r.license || r.licenses || '').trim().toLowerCase();
      const typeId = typeLabel && !typeLabel.includes('unlicensed') ? (typeByName[typeLabel] || null) : null;
      const entityId = await entityIdFromUpn(upn);
      const dexp = /^\d{4}-\d{2}-\d{2}/.test(String(r.date_expiration || '')) ? String(r.date_expiration).slice(0, 10) : null;
      const statut = normStatut(r.statut);
      const existing = await one('SELECT id FROM dsi_licenses WHERE lower(upn) = $1', [upn]);
      if (existing) {
        await run(`UPDATE dsi_licenses SET display_name=$1, prenom=$2, nom=$3, license_type_id=$4,
                     date_expiration=$5, statut=$6, entity_id=COALESCE($7, entity_id),
                     updated_by=$8, updated_at=now() WHERE id=$9`,
          [r.display_name || null, r.prenom || null, r.nom || null, typeId, dexp, statut, entityId, userId, existing.id]);
        updated++;
      } else {
        await run(`INSERT INTO dsi_licenses (display_name, upn, prenom, nom, license_type_id,
                     date_expiration, statut, entity_id, created_by, updated_by)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
          [r.display_name || null, upn, r.prenom || null, r.nom || null, typeId, dexp, statut, entityId, userId]);
        created++;
      }
    } catch (e) { errors.push({ upn, error: e.message }); }
  }
  return { created, updated, skipped, errors };
}

module.exports = {
  listLicenses, getLicense, getStats, getReportData,
  createLicense, updateLicense, deleteLicense, importRows, entityIdFromUpn,
  getFxRate, setFxRate,
};
