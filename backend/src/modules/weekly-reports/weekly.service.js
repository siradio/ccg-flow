// =============================================================================
// Service du module « Rapport hebdomadaire BU ».
// En-tête (weekly_reports) + lignes (weekly_report_lines). Les gabarits (sections,
// colonnes, formules) sont en code (weekly.gabarits.js) ; le calcul des champs dérivés
// est fait à la LECTURE (weekly.compute.js) — la base ne stocke que les saisies.
// =============================================================================
const { all, one, run, withTransaction } = require('../../db');
const { getGabarit } = require('./weekly.gabarits');
const { computeSection } = require('./weekly.compute');
const { buildPrefill } = require('./weekly.prefill');
const { getBuSeed } = require('./weekly.seeds');
const { loadBuProducts, annotateSectionRows, LABEL_COL } = require('./weekly.refmatch');

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const isDate = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ''));

// Lundi (début), samedi et dimanche (fin) de la semaine contenant `dateStr`.
function weekBounds(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const dow = d.getUTCDay(); // 0=dim..6=sam
  const diffToMonday = (dow === 0 ? -6 : 1 - dow);
  const monday = new Date(d); monday.setUTCDate(d.getUTCDate() + diffToMonday);
  const saturday = new Date(monday); saturday.setUTCDate(monday.getUTCDate() + 5);
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const iso = (x) => x.toISOString().slice(0, 10);
  return { lundi: iso(monday), samedi: iso(saturday), dimanche: iso(sunday) };
}

// ---- Lecture -----------------------------------------------------------------
async function listReports({ visibleBU = null, businessUnitId = null, semaineDu = null, statut = null } = {}) {
  const where = [];
  const params = [];
  if (visibleBU !== null) { params.push(visibleBU); where.push(`r.business_unit_id = ANY($${params.length}::int[])`); }
  if (businessUnitId) { params.push(businessUnitId); where.push(`r.business_unit_id = $${params.length}`); }
  if (isDate(semaineDu)) { params.push(semaineDu.slice(0, 10)); where.push(`r.semaine_du = $${params.length}`); }
  if (statut) { params.push(statut); where.push(`r.statut = $${params.length}`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return all(
    `SELECT r.*, bu.code AS bu_code, bu.nom AS bu_nom,
            NULLIF(TRIM(CONCAT(us.prenom, ' ', us.nom)), '') AS soumis_par_nom
     FROM weekly_reports r
     JOIN business_units bu ON bu.id = r.business_unit_id
     LEFT JOIN users us ON us.id = r.soumis_par
     ${clause}
     ORDER BY r.semaine_du DESC, bu.nom`, params);
}

async function getReportHeader(id) {
  return one(
    `SELECT r.*, bu.code AS bu_code, bu.nom AS bu_nom
     FROM weekly_reports r JOIN business_units bu ON bu.id = r.business_unit_id
     WHERE r.id = $1`, [id]);
}

// Rapport complet : en-tête + gabarit + sections avec lignes calculées.
async function getReport(id) {
  const header = await getReportHeader(id);
  if (!header) return null;
  const gabarit = getGabarit(header.gabarit);
  const rawLines = await all(
    `SELECT * FROM weekly_report_lines WHERE report_id = $1 ORDER BY section_key, ordre, id`, [id]);
  const jours = header.jours_travailles || 6;
  const sections = (gabarit?.sections || []).map((section) => {
    const lines = rawLines
      .filter((l) => l.section_key === section.key)
      .map((l) => ({ id: l.id, line_key: l.line_key, ordre: l.ordre, libelle: l.libelle, source: l.source, data: l.data || {} }));
    computeSection(section, lines, jours);
    return { ...section, lines };
  });
  return { ...header, gabarit_def: { key: gabarit?.key, label: gabarit?.label }, sections };
}

// ---- Création (seed des lignes figées depuis le gabarit) ---------------------
async function createReport({ business_unit_id, gabarit, semaine_du, jours_travailles, directeur, inclut_dimanche, userId }) {
  const def = getGabarit(gabarit);
  if (!def) throw Object.assign(new Error('Gabarit inconnu.'), { status: 400 });
  if (!isDate(semaine_du)) throw Object.assign(new Error('Semaine invalide.'), { status: 400 });
  const { lundi, samedi, dimanche } = weekBounds(semaine_du.slice(0, 10));
  const dim = inclut_dimanche === true || inclut_dimanche === 'true';
  const fin = dim ? dimanche : samedi;          // la BU travaille-t-elle le dimanche ?
  const jours = Number(jours_travailles) || (dim ? 7 : 6);
  return withTransaction(async (tx) => {
    const existing = await tx.one(
      `SELECT id FROM weekly_reports WHERE business_unit_id = $1 AND semaine_du = $2`, [business_unit_id, lundi]);
    if (existing) throw Object.assign(new Error('Un rapport existe déjà pour cette BU et cette semaine.'), { status: 409 });
    const ins = await tx.one(
      `INSERT INTO weekly_reports (business_unit_id, gabarit, semaine_du, semaine_au, jours_travailles, directeur, inclut_dimanche, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
      [business_unit_id, gabarit, lundi, fin, jours, directeur || null, dim, userId]);
    const reportId = ins.id;
    // Seed des lignes figées (sections fixed) : une ligne par indicateur, avec objectif préréférencé.
    for (const section of def.sections) {
      if (section.type !== 'fixed') continue;
      let ordre = 0;
      for (const line of section.lines) {
        const data = {};
        if (line.objectif !== undefined && line.objectif !== null) data.objectif = line.objectif;
        await tx.run(
          `INSERT INTO weekly_report_lines (report_id, section_key, line_key, ordre, libelle, data)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
          [reportId, section.key, line.line_key, ordre++, line.libelle, JSON.stringify(data)]);
      }
    }
    // Lignes de référence pré-remplies « comme dans Excel » (produits, matières, lots, objectifs/seuils)
    // appariées à la BU — pré-remplit les sections répétables + applique les objectifs sur les lignes figées.
    const bu = await tx.one(`SELECT code, nom FROM business_units WHERE id = $1`, [business_unit_id]);
    const seed = getBuSeed(bu?.nom, bu?.code, gabarit);
    if (seed) {
      for (const [sectionKey, patches] of Object.entries(seed.fixed || {})) {
        for (const [lineKey, patch] of Object.entries(patches)) {
          await tx.run(
            `UPDATE weekly_report_lines SET data = data || $4::jsonb
             WHERE report_id = $1 AND section_key = $2 AND line_key = $3`,
            [reportId, sectionKey, lineKey, JSON.stringify(patch)]);
        }
      }
      // Réconciliation des libellés de référence avec le référentiel produit de la BU.
      const products = await loadBuProducts(business_unit_id);
      for (const [sectionKey, rows] of Object.entries(seed.sections || {})) {
        annotateSectionRows(sectionKey, rows, products);
        let ordre = 0;
        for (const row of rows) {
          await tx.run(
            `INSERT INTO weekly_report_lines (report_id, section_key, line_key, ordre, libelle, data, source)
             VALUES ($1,$2,NULL,$3,NULL,$4::jsonb,'reference')`,
            [reportId, sectionKey, ordre++, JSON.stringify(row)]);
        }
      }
    }
    return reportId;
  });
}

// ---- Mise à jour en-tête -----------------------------------------------------
async function updateHeader(id, { directeur, jours_travailles, commentaire, userId }) {
  await run(
    `UPDATE weekly_reports SET directeur = COALESCE($2, directeur),
       jours_travailles = COALESCE($3, jours_travailles),
       commentaire = COALESCE($4, commentaire), updated_by = $5, updated_at = now()
     WHERE id = $1`,
    [id, directeur ?? null, num(jours_travailles), commentaire ?? null, userId]);
}

// ---- Enregistrement des valeurs d'une ligne figée ----------------------------
async function saveFixedLine(id, { section_key, line_key, data, userId }) {
  await run(
    `UPDATE weekly_report_lines SET data = $4::jsonb, source = 'manuel', updated_at = now()
     WHERE report_id = $1 AND section_key = $2 AND line_key = $3`,
    [id, section_key, line_key, JSON.stringify(data || {})]);
  await touch(id, userId);
}

// ---- Lignes libres (sections répétables) -------------------------------------
async function addRow(id, { section_key, libelle, data, userId }) {
  const ord = await one(
    `SELECT COALESCE(MAX(ordre), -1) + 1 AS n FROM weekly_report_lines WHERE report_id = $1 AND section_key = $2`,
    [id, section_key]);
  const row = await one(
    `INSERT INTO weekly_report_lines (report_id, section_key, line_key, ordre, libelle, data)
     VALUES ($1,$2,NULL,$3,$4,$5::jsonb) RETURNING id`,
    [id, section_key, ord.n, libelle || null, JSON.stringify(data || {})]);
  await touch(id, userId);
  return row.id;
}

async function updateRow(id, lineId, { libelle, data, userId }) {
  await run(
    `UPDATE weekly_report_lines SET libelle = COALESCE($3, libelle), data = $4::jsonb, updated_at = now()
     WHERE id = $2 AND report_id = $1 AND line_key IS NULL`,
    [id, lineId, libelle ?? null, JSON.stringify(data || {})]);
  await touch(id, userId);
}

async function deleteRow(id, lineId, userId) {
  await run(`DELETE FROM weekly_report_lines WHERE id = $2 AND report_id = $1 AND line_key IS NULL`, [id, lineId]);
  await touch(id, userId);
}

// ---- Transitions de statut ---------------------------------------------------
async function submit(id, userId) {
  await run(
    `UPDATE weekly_reports SET statut = 'soumis', soumis_par = $2, soumis_le = now(), updated_by = $2, updated_at = now()
     WHERE id = $1 AND statut = 'brouillon'`, [id, userId]);
}
async function reopen(id, userId) {
  await run(
    `UPDATE weekly_reports SET statut = 'brouillon', soumis_par = NULL, soumis_le = NULL, updated_by = $2, updated_at = now()
     WHERE id = $1 AND statut = 'soumis'`, [id, userId]);
}
async function validate(id, userId) {
  await run(
    `UPDATE weekly_reports SET statut = 'valide', valide_par = $2, valide_le = now(), updated_by = $2, updated_at = now()
     WHERE id = $1 AND statut = 'soumis'`, [id, userId]);
}

async function deleteReport(id) {
  await run(`DELETE FROM weekly_reports WHERE id = $1`, [id]);
}

// ---- Pré-remplissage depuis les données existantes --------------------------
// Alimente les sections répétables (production, stocks, ventes…) à partir des modules
// Production et Stock. Idempotent : les lignes auto sont repérées par data.product_id et
// mises à jour (les colonnes saisies manuellement, hors source, sont préservées).
// Renvoie un récapitulatif { section_key: nb_lignes } pour information.
async function prefill(id, userId) {
  const header = await getReportHeader(id);
  if (!header) throw Object.assign(new Error('Rapport introuvable.'), { status: 404 });
  const bySection = await buildPrefill(header.gabarit, header.business_unit_id, header.semaine_du, header.semaine_au);
  const srcTag = (sectionKey) => (sectionKey === 'production' ? 'auto:production' : 'auto:stock');
  const summary = {};
  // Colonne « libellé » de chaque section répétable (pour apparier les lignes de référence seedées
  // qui n'ont pas de product_id).
  const LABEL_COL = { production: 'reference', stocks: 'article', ventes_produit: 'produit', stocks_rotation_ca: 'produit' };
  const norm = (v) => String(v || '').trim().toLowerCase();
  await withTransaction(async (tx) => {
    for (const [sectionKey, rows] of Object.entries(bySection)) {
      const existing = await tx.all(
        `SELECT id, data FROM weekly_report_lines WHERE report_id = $1 AND section_key = $2 AND line_key IS NULL`,
        [id, sectionKey]);
      const labelCol = LABEL_COL[sectionKey];
      const byPid = new Map();
      const byLabel = new Map();
      for (const e of existing) {
        const pid = e.data && e.data.product_id;
        if (pid !== undefined && pid !== null) byPid.set(Number(pid), e);
        const lbl = labelCol && e.data ? norm(e.data[labelCol]) : '';
        if (lbl && !byLabel.has(lbl)) byLabel.set(lbl, e);
      }
      const maxOrd = await tx.one(
        `SELECT COALESCE(MAX(ordre), -1) AS n FROM weekly_report_lines WHERE report_id = $1 AND section_key = $2`,
        [id, sectionKey]);
      let ordre = (maxOrd?.n ?? -1) + 1;
      for (const r of rows) {
        // Apparier d'abord par product_id, sinon par libellé (ligne de référence pré-remplie).
        const found = byPid.get(Number(r.product_id)) || (labelCol ? byLabel.get(norm(r[labelCol])) : null);
        if (found) {
          const merged = { ...(found.data || {}), ...r }; // la source écrase ses colonnes, garde le reste
          await tx.run(
            `UPDATE weekly_report_lines SET data = $3::jsonb, source = $4, updated_at = now() WHERE id = $2 AND report_id = $1`,
            [id, found.id, JSON.stringify(merged), srcTag(sectionKey)]);
        } else {
          await tx.run(
            `INSERT INTO weekly_report_lines (report_id, section_key, line_key, ordre, libelle, data, source)
             VALUES ($1,$2,NULL,$3,NULL,$4::jsonb,$5)`,
            [id, sectionKey, ordre++, JSON.stringify(r), srcTag(sectionKey)]);
        }
      }
      summary[sectionKey] = rows.length;
    }
    await tx.run(`UPDATE weekly_reports SET updated_by = $2, updated_at = now() WHERE id = $1`, [id, userId || null]);
  });
  return summary;
}

// (Ré)applique la réconciliation au référentiel produit sur les lignes de référence EXISTANTES
// d'un rapport, sans toucher aux valeurs saisies : ne met à jour que les métadonnées ref_* et
// product_id (lien). Utile pour les rapports créés avant l'ajout de la réconciliation.
async function reconcileReferences(id, userId) {
  const header = await getReportHeader(id);
  if (!header) throw Object.assign(new Error('Rapport introuvable.'), { status: 404 });
  const products = await loadBuProducts(header.business_unit_id);
  const tally = { lie: 0, approx: 0, manquant: 0 };
  await withTransaction(async (tx) => {
    for (const sectionKey of Object.keys(LABEL_COL)) {
      const lines = await tx.all(
        `SELECT id, data FROM weekly_report_lines WHERE report_id = $1 AND section_key = $2 AND line_key IS NULL`,
        [id, sectionKey]);
      for (const l of lines) {
        const data = { ...(l.data || {}) };
        // Repart du libellé Excel d'origine s'il a déjà été lié, sinon du libellé courant.
        const labelCol = LABEL_COL[sectionKey];
        const probe = { [labelCol]: data.ref_excel || data[labelCol] };
        // Nettoie les anciennes annotations avant de recalculer.
        for (const k of ['ref_status', 'ref_code', 'ref_ref', 'ref_excel', 'ref_suggestion', 'ref_suggestion_code', 'ref_score', 'ref_todo']) delete data[k];
        annotateSectionRows(sectionKey, [probe], products);
        // N'adopte PAS le renommage sur un rapport existant (préserve le libellé affiché) ;
        // ne reporte que le lien + les métadonnées d'indication.
        if (probe.product_id !== undefined && data.product_id === undefined) data.product_id = probe.product_id;
        Object.assign(data, { ref_status: probe.ref_status, ref_code: probe.ref_code, ref_ref: probe.ref_ref, ref_excel: probe.ref_excel, ref_suggestion: probe.ref_suggestion, ref_suggestion_code: probe.ref_suggestion_code, ref_score: probe.ref_score, ref_todo: probe.ref_todo });
        if (probe.ref_status) tally[probe.ref_status]++;
        await tx.run(`UPDATE weekly_report_lines SET data = $3::jsonb WHERE id = $2 AND report_id = $1`, [id, l.id, JSON.stringify(data)]);
      }
    }
  });
  await touch(id, userId);
  return { report: await getReport(id), tally };
}

async function touch(id, userId) {
  await run(`UPDATE weekly_reports SET updated_by = $2, updated_at = now() WHERE id = $1`, [id, userId || null]);
}

// Charge (ou recharge) les lignes de référence « comme dans Excel » dans un rapport EXISTANT.
// Idempotent : une section répétable qui a déjà des lignes n'est pas touchée (pas de doublon) ;
// les objectifs figés (ventes…) sont toujours (ré)appliqués s'ils sont encore vides.
async function seedReferences(id, userId) {
  const header = await getReportHeader(id);
  if (!header) throw Object.assign(new Error('Rapport introuvable.'), { status: 404 });
  const seed = getBuSeed(header.bu_nom, header.bu_code, header.gabarit);
  const summary = {};
  if (!seed) return { report: await getReport(id), summary };
  await withTransaction(async (tx) => {
    for (const [sectionKey, patches] of Object.entries(seed.fixed || {})) {
      for (const [lineKey, patch] of Object.entries(patches)) {
        // N'écrase pas un objectif déjà saisi : ne pose que les clés encore absentes.
        await tx.run(
          `UPDATE weekly_report_lines SET data = $4::jsonb || data
             WHERE report_id = $1 AND section_key = $2 AND line_key = $3`,
          [id, sectionKey, lineKey, JSON.stringify(patch)]);
      }
    }
    const products = await loadBuProducts(header.business_unit_id);
    for (const [sectionKey, rows] of Object.entries(seed.sections || {})) {
      const existing = await tx.all(
        `SELECT 1 FROM weekly_report_lines WHERE report_id = $1 AND section_key = $2 AND line_key IS NULL LIMIT 1`,
        [id, sectionKey]);
      if (existing.length) { summary[sectionKey] = 0; continue; } // déjà des lignes → on ne touche pas
      annotateSectionRows(sectionKey, rows, products);
      let ordre = 0;
      for (const row of rows) {
        await tx.run(
          `INSERT INTO weekly_report_lines (report_id, section_key, line_key, ordre, libelle, data, source)
           VALUES ($1,$2,NULL,$3,NULL,$4::jsonb,'reference')`,
          [id, sectionKey, ordre++, JSON.stringify(row)]);
      }
      summary[sectionKey] = rows.length;
    }
  });
  await touch(id, userId);
  return { report: await getReport(id), summary };
}

module.exports = {
  weekBounds, listReports, getReportHeader, getReport, createReport,
  updateHeader, saveFixedLine, addRow, updateRow, deleteRow,
  submit, reopen, validate, deleteReport, prefill, seedReferences, reconcileReferences,
};
