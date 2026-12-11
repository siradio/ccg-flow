// Module QHSE — Volet SST (SST-03). Accidents / incidents / presque-accidents : fiche + enquête +
// actions + clôture (verrou). Pas de données médicales individuelles.
const { all, one, run } = require('../../db');
const { sendMail, renderMailTemplate } = require('../../utils/mailer');
const branding = require('../referentials/entity-branding.service');
const { generateAccidentDeclarationPdf } = require('./qhse.pdf');

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const isEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());
const STATUTS = ['declare', 'enquete', 'cloture'];
// Coercition d'un booléen de formulaire (case à cocher / select Oui/Non) : '' ou null → NULL (non
// renseigné), sinon true/false. Évite le 22P02 sur colonne boolean.
const B = v => (v === '' || v == null ? null : (v === true || v === 'true' || v === 'on' || v === 1 || v === '1'));
const numOrNull = v => (v === '' || v == null ? null : Number(v));

// Champs texte libres de la fiche CQ-ER 001 persistés à l'édition (en plus des champs historiques).
const TEXT_FIELDS = [
  'unite_travail', 'lieu', 'description', 'enquete', 'causes',
  'personne_nom', 'personne_fonction', 'personne_matricule', 'personne_sexe', 'heure_evenement',
  'nature_evenement', 'nature_autre', 'tache_en_cours', 'equipement_implique',
  'partie_corps', 'type_lesion', 'produit_expose', 'dommage_description',
  'mesures_immediates', 'premiers_soins_par', 'transfert_lieu',
  'cause_directe', 'cause_racine',
  'declarant_nom', 'chef_service_nom', 'responsable_hse_nom', 'direction_rh_nom',
  'declarant_email', 'chef_service_email', 'responsable_hse_email', 'direction_rh_email',
];
const DATE_FIELDS = ['date_evenement', 'date_emission', 'declarant_date', 'chef_service_date', 'responsable_hse_date', 'direction_rh_date'];
const BOOL_FIELDS = ['blessure', 'exposition_chimique', 'dommage_materiel', 'transfert_medical', 'repos_guerison'];

async function listAccidents() {
  return all(
    `SELECT a.*, bu.nom AS bu_nom, ent.code AS entite_code,
            (SELECT COUNT(*)::int FROM qhse_sst_accident_actions x WHERE x.accident_id = a.id AND x.statut <> 'faite') AS nb_actions_ouvertes
       FROM qhse_sst_accidents a LEFT JOIN business_units bu ON bu.id = a.business_unit_id
       LEFT JOIN entities ent ON ent.id = a.entity_id
      ORDER BY a.date_evenement DESC NULLS LAST, a.id DESC`
  );
}

async function createAccident(user, b) {
  const a = await one(
    `INSERT INTO qhse_sst_accidents
       (date_evenement, type_evenement, business_unit_id, entity_id, unite_travail, lieu, description, jours_perdus,
        personne_nom, personne_matricule, nature_evenement, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [b.date_evenement || null, b.type_evenement || 'presque_accident', b.business_unit_id || null, b.entity_id || null,
      b.unite_travail || null, b.lieu || null, b.description || null, numOrNull(b.jours_perdus),
      b.personne_nom || null, b.personne_matricule || null, b.nature_evenement || null, user.id]
  );
  const numero = 'SST-' + String(a.id).padStart(5, '0');
  await run('UPDATE qhse_sst_accidents SET numero = $1 WHERE id = $2', [numero, a.id]);
  return { ...a, numero };
}

async function getAccidentDetail(id) {
  const a = await one(`SELECT a.*, bu.nom AS bu_nom, ent.code AS entite_code FROM qhse_sst_accidents a LEFT JOIN business_units bu ON bu.id = a.business_unit_id LEFT JOIN entities ent ON ent.id = a.entity_id WHERE a.id = $1`, [id]);
  if (!a) return null;
  const actions = await all('SELECT * FROM qhse_sst_accident_actions WHERE accident_id = $1 ORDER BY ordre, id', [id]);
  return { ...a, actions };
}

async function updateAccident(user, id, b) {
  const a = await one('SELECT statut FROM qhse_sst_accidents WHERE id = $1', [id]);
  if (!a) throw httpError(404, 'Événement introuvable.');
  if (a.statut === 'cloture') throw httpError(409, 'Événement clôturé : non modifiable.');
  const statut = b.statut && STATUTS.includes(b.statut) && b.statut !== 'cloture' ? b.statut : a.statut;

  // Builder dynamique : champs figés (type/BU/entité/jours/statut) + champs texte/date/booléens de la
  // fiche CQ-ER 001. Toute colonne absente du payload reste inchangée côté formulaire (il renvoie tout).
  const sets = ['updated_at = now()'];
  const params = [];
  const put = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  put('type_evenement', b.type_evenement || 'presque_accident');
  put('business_unit_id', b.business_unit_id || null);
  put('entity_id', b.entity_id || null);
  put('jours_perdus', numOrNull(b.jours_perdus));
  put('statut', statut);
  for (const f of TEXT_FIELDS) if (f in b) put(f, b[f] || null);
  for (const f of DATE_FIELDS) if (f in b) put(f, b[f] || null);
  for (const f of BOOL_FIELDS) if (f in b) put(f, B(b[f]));
  params.push(id);
  await run(`UPDATE qhse_sst_accidents SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  return getAccidentDetail(id);
}

async function saveActions(user, id, rows) {
  const a = await one('SELECT statut FROM qhse_sst_accidents WHERE id = $1', [id]);
  if (!a) throw httpError(404, 'Événement introuvable.');
  if (a.statut === 'cloture') throw httpError(409, 'Événement clôturé : non modifiable.');
  await run('DELETE FROM qhse_sst_accident_actions WHERE accident_id = $1', [id]);
  let i = 0;
  for (const x of rows || []) {
    await run(
      `INSERT INTO qhse_sst_accident_actions (accident_id, type_action, description, responsable, echeance, statut, date_realisation, ordre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, x.type_action || null, x.description || null, x.responsable || null, x.echeance || null,
        x.statut || 'a_faire', x.date_realisation || null, i++]
    );
  }
  return getAccidentDetail(id);
}

// Suppression d'un événement SST : refusée s'il est clôturé (enregistrement finalisé). Sinon les
// actions liées sont supprimées en cascade (FK ON DELETE CASCADE).
async function deleteAccident(user, id) {
  const a = await one('SELECT statut FROM qhse_sst_accidents WHERE id = $1', [id]);
  if (!a) throw httpError(404, 'Événement introuvable.');
  if (a.statut === 'cloture') throw httpError(409, 'Impossible de supprimer un événement clôturé.');
  await run('DELETE FROM qhse_sst_accidents WHERE id = $1', [id]);
  return { deleted: true };
}

async function closeAccident(user, id) {
  const a = await one('SELECT statut FROM qhse_sst_accidents WHERE id = $1', [id]);
  if (!a) throw httpError(404, 'Événement introuvable.');
  if (a.statut === 'cloture') throw httpError(409, 'Événement déjà clôturé.');
  await run(`UPDATE qhse_sst_accidents SET statut='cloture', closed_by=$1, closed_at=now(), updated_at=now() WHERE id=$2`, [user.id, id]);
  return getAccidentDetail(id);
}

// --- Heures travaillées (saisie mensuelle par BU) + indicateurs TF / TG -----------------------
async function listHours(annee) {
  const y = Number(annee) || new Date().getFullYear();
  const bus = await all('SELECT id, nom FROM business_units ORDER BY nom');
  const rows = await all('SELECT business_unit_id, mois, heures FROM qhse_sst_hours WHERE annee = $1', [y]);
  const map = {};
  for (const r of rows) map[`${r.business_unit_id}-${r.mois}`] = Number(r.heures);
  // Grille BU × 12 mois (valeurs existantes ou 0).
  return bus.map(bu => ({
    business_unit_id: bu.id, bu_nom: bu.nom,
    mois: Array.from({ length: 12 }, (_, i) => map[`${bu.id}-${i + 1}`] ?? 0),
    total: Array.from({ length: 12 }, (_, i) => map[`${bu.id}-${i + 1}`] ?? 0).reduce((a, b) => a + b, 0),
  }));
}

async function saveHours(user, annee, rows) {
  const y = Number(annee) || new Date().getFullYear();
  for (const r of rows || []) {
    const buId = Number(r.business_unit_id);
    const mois = Number(r.mois);
    if (!buId || !(mois >= 1 && mois <= 12)) continue;
    const heures = r.heures === '' || r.heures == null ? 0 : Number(r.heures);
    await run(
      `INSERT INTO qhse_sst_hours (business_unit_id, annee, mois, heures, created_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (business_unit_id, annee, mois)
       DO UPDATE SET heures = EXCLUDED.heures, updated_at = now()`,
      [buId, y, mois, heures, user.id]);
  }
  return indicators(y);
}

// Indicateurs TF/TG, éventuellement filtrés par entité et/ou BU (filters = { entityId, businessUnitId }).
// Les heures travaillées sont saisies par BU ; l'entité est portée par la BU (business_units.entity_id,
// migration 159), d'où la jointure. Les accidents portent directement entité + BU.
async function indicators(annee, filters = {}) {
  const y = Number(annee) || new Date().getFullYear();

  // Heures travaillées (dénominateur) : Σ des heures des BU retenues par le filtre.
  const hParts = ['h.annee = $1'];
  const hParams = [y];
  let hJoin = '';
  if (filters.entityId != null) {
    hParams.push(filters.entityId);
    hJoin = ' JOIN business_units bu ON bu.id = h.business_unit_id';
    hParts.push(`bu.entity_id = $${hParams.length}`);
  }
  if (filters.businessUnitId != null) {
    hParams.push(filters.businessUnitId);
    hParts.push(`h.business_unit_id = $${hParams.length}`);
  }
  const heuresRow = await one(
    `SELECT COALESCE(SUM(h.heures),0)::float AS h FROM qhse_sst_hours h${hJoin} WHERE ${hParts.join(' AND ')}`, hParams);
  const heures = heuresRow ? heuresRow.h : 0;

  // Accidents (numérateur) : filtrés par entité / BU directement sur la fiche.
  const aParts = ['date_evenement IS NOT NULL', 'EXTRACT(YEAR FROM date_evenement) = $1'];
  const aParams = [y];
  if (filters.entityId != null) { aParams.push(filters.entityId); aParts.push(`entity_id = $${aParams.length}`); }
  if (filters.businessUnitId != null) { aParams.push(filters.businessUnitId); aParts.push(`business_unit_id = $${aParams.length}`); }
  const accRow = await one(
    `SELECT COUNT(*) FILTER (WHERE type_evenement = 'accident_arret')::int AS arret,
            COALESCE(SUM(jours_perdus),0)::int AS jours
       FROM qhse_sst_accidents WHERE ${aParts.join(' AND ')}`, aParams);
  const nbAccidentsArret = accRow ? accRow.arret : 0;
  const joursPerdus = accRow ? accRow.jours : 0;
  const tf = heures > 0 ? Number(((nbAccidentsArret * 1e6) / heures).toFixed(2)) : null;
  const tg = heures > 0 ? Number(((joursPerdus * 1e3) / heures).toFixed(2)) : null;
  return { annee: y, heures, nbAccidentsArret, joursPerdus, tf, tg };
}

// Libellés lisibles pour l'e-mail (sans dépendre de l'i18n front).
const TYPE_LBL = { accident_arret: 'Accident avec arrêt', accident_sans_arret: 'Accident sans arrêt', presque_accident: 'Presque-accident', situation_dangereuse: 'Situation dangereuse' };
const NATURE_LBL = { accident_travail: 'Accident du travail', incident_sans_blessure: 'Incident sans blessure', exposition_produit: 'Exposition à un produit', presqu_accident: 'Presqu\'accident', autre: 'Autre' };
const dfr = v => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

// Génère le rapport (PDF CQ-ER 001) et l'envoie par e-mail aux responsables renseignés sur la fiche
// (déclarant, chef de service, responsable HSE, direction RH). Au moins un e-mail valide est requis.
async function sendAccidentReport(user, id) {
  const a = await getAccidentDetail(id);
  if (!a) throw httpError(404, 'Événement introuvable.');
  const named = [
    { nom: a.declarant_nom, email: a.declarant_email, role: 'Déclarant' },
    { nom: a.chef_service_nom, email: a.chef_service_email, role: 'Chef de service' },
    { nom: a.responsable_hse_nom, email: a.responsable_hse_email, role: 'Responsable HSE' },
    { nom: a.direction_rh_nom, email: a.direction_rh_email, role: 'Direction RH' },
  ].filter(r => isEmail(r.email));
  const to = [...new Set(named.map(r => r.email.trim()))];
  if (!to.length) throw httpError(400, "Aucun e-mail de responsable valide n'est renseigné sur la fiche (section Validation / signatures).");

  let logoBuffer = null;
  if (a.entity_id) { try { logoBuffer = (await branding.getEntityImages(a.entity_id)).logo || null; } catch { /* logo CCG par défaut */ } }
  const pdf = await generateAccidentDeclarationPdf({ a, logoBuffer });

  const row = (k, v) => `<tr><td style="padding:3px 10px 3px 0;color:#6b7280;">${k}</td><td style="padding:3px 0;"><strong>${v || '—'}</strong></td></tr>`;
  const bodyHtml = `
    <p>Bonjour,</p>
    <p>Veuillez trouver ci-joint la fiche de déclaration d'accident / incident / exposition <strong>${a.numero || ''}</strong>, pour information et suite à donner.</p>
    <table style="border-collapse:collapse;margin:8px 0;">
      ${row('N° de fiche', a.numero)}
      ${row('Date de l\'événement', dfr(a.date_evenement))}
      ${row('Classification', TYPE_LBL[a.type_evenement] || a.type_evenement)}
      ${row('Nature', NATURE_LBL[a.nature_evenement] || a.nature_evenement)}
      ${row('Personne concernée', a.personne_nom)}
      ${row('Entité / BU', [a.entite_code, a.bu_nom].filter(Boolean).join(' · '))}
      ${row('Unité de travail', a.unite_travail)}
      ${row('Lieu', a.lieu)}
      ${row('Jours perdus', a.jours_perdus ?? '—')}
    </table>
    <p style="color:#6b7280;">Circonstances :</p>
    <p>${(a.description || '—').replace(/\n/g, '<br>')}</p>
    <p>La fiche complète (format officiel CQ-ER 001) est en pièce jointe.</p>
    <p>Cordialement,<br>Service QHSE — Groupe CCG</p>`;
  const html = renderMailTemplate({ title: `Déclaration d'accident ${a.numero || ''}`.trim(), bodyHtml });

  await sendMail({
    to: to.join(', '),
    subject: `Déclaration d'accident ${a.numero || ''} — Groupe CCG`.trim(),
    html,
    text: `Fiche de déclaration d'accident ${a.numero || ''}. Détail en pièce jointe.`,
    attachments: [{ filename: `fiche-declaration-${a.numero || id}.pdf`, content: pdf, contentType: 'application/pdf' }],
  });

  await run('UPDATE qhse_sst_accidents SET rapport_envoye_at = now(), rapport_destinataires = $1 WHERE id = $2', [to.join(', '), id]);
  return { sent: true, recipients: to };
}

module.exports = { listAccidents, createAccident, getAccidentDetail, updateAccident, saveActions, closeAccident, deleteAccident, listHours, saveHours, indicators, sendAccidentReport };
