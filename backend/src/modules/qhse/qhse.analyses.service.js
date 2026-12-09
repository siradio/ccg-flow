const { all, one, run } = require('../../db');
const { mostSpecific, conformiteResultat, conformiteGlobale } = require('./qhse.conformite');
const ncService = require('./qhse.nc.service');
const liberationService = require('./qhse.liberation.service');

// ---- Moteur de conformité (logique pure dans qhse.conformite.js) ----------------------------
// Résout la spécification en vigueur pour un paramètre donné et un échantillon (produit / famille /
// format). La plus spécifique l'emporte : produit+format > produit > famille+format > famille > générique.
async function resolveSpec(parameterId, sample) {
  // Depuis la refonte (migration 158), le format est une propriété TEXTE du produit : l'échantillon
  // ne porte plus de format_id, et le référentiel Format (qhse_formats, ex. « ERCA 125 g ») diverge
  // du format texte du produit (ex. « 125g*4 »). On ne filtre donc PLUS sur le format :
  //  • une spécification rattachée à un PRODUIT s'applique dès que le produit correspond (le produit
  //    encode déjà son format — le format_id de la spéc devient redondant) ;
  //  • une spécification générique ou par FAMILLE s'applique par famille.
  // mostSpecific départage ensuite (produit > famille > générique).
  const specs = await all(
    `SELECT * FROM qhse_specifications
      WHERE parameter_id = $1 AND actif = true
        AND (
          product_id = $2
          OR (product_id IS NULL AND (category_id IS NULL OR category_id = $3))
        )
      ORDER BY version DESC, id DESC`,
    [parameterId, sample.product_id || null, sample.category_id || null]
  );
  return mostSpecific(specs);
}

// ---- Échantillons ---------------------------------------------------------------------------
async function listSamples() {
  // verdict de l'échantillon = agrégat de ses analyses (NC dès qu'une analyse est NC ; conforme si
  // toutes conformes ; sinon en attente). derniere_analyse = date d'analyse la plus récente
  // (date_analyse saisie, à défaut validation, à défaut création).
  return all(
    `SELECT s.*, p.designation AS product_nom, COALESCE(p.format, f.libelle) AS format_libelle, bu.nom AS bu_nom,
            ent.code AS entite_code,
            (SELECT COUNT(*)::int FROM qhse_analyses a WHERE a.sample_id = s.id) AS nb_analyses,
            (SELECT MAX(COALESCE(a.date_analyse, a.validated_at::date, a.created_at::date))
               FROM qhse_analyses a WHERE a.sample_id = s.id) AS derniere_analyse,
            CASE
              WHEN EXISTS (SELECT 1 FROM qhse_analyses a WHERE a.sample_id = s.id AND a.conformite = 'non_conforme') THEN 'non_conforme'
              WHEN (SELECT COUNT(*) FROM qhse_analyses a WHERE a.sample_id = s.id) > 0
                   AND (SELECT COUNT(*) FROM qhse_analyses a WHERE a.sample_id = s.id AND a.conformite = 'conforme')
                     = (SELECT COUNT(*) FROM qhse_analyses a WHERE a.sample_id = s.id) THEN 'conforme'
              ELSE 'en_attente'
            END AS verdict
       FROM qhse_samples s
       LEFT JOIN products p ON p.id = s.product_id
       LEFT JOIN qhse_formats f ON f.id = s.format_id
       LEFT JOIN business_units bu ON bu.id = s.business_unit_id
       LEFT JOIN entities ent ON ent.id = s.entity_id
      ORDER BY s.created_at DESC`
  );
}

// Suppression d'un échantillon : refusée si une analyse validée existe (bulletin/libération émis →
// traçabilité). Sinon, les analyses et leurs résultats sont supprimés en cascade (FK ON DELETE
// CASCADE) ; les NC / libérations / contrôles liés voient leur sample_id remis à NULL (SET NULL).
async function deleteSample(user, id) {
  const sample = await one('SELECT id FROM qhse_samples WHERE id = $1', [id]);
  if (!sample) throw httpError(404, 'Échantillon introuvable.');
  const validee = await one(
    `SELECT 1 FROM qhse_analyses WHERE sample_id = $1 AND statut = 'valide' LIMIT 1`, [id]);
  if (validee) throw httpError(409, 'Impossible de supprimer : cet échantillon contient des analyses validées. Rouvrez-les d\'abord.');
  await run('DELETE FROM qhse_samples WHERE id = $1', [id]);
  return { deleted: true };
}

async function createSample(user, b) {
  const s = await one(
    `INSERT INTO qhse_samples (product_id, format_id, business_unit_id, entity_id, numero_lot, nature, dp, de, motif, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [b.product_id || null, b.format_id || null, b.business_unit_id || null, b.entity_id || null, b.numero_lot || null,
      b.nature || null, b.dp || null, b.de || null, b.motif || null, user.id]
  );
  const numero = 'ECH-' + String(s.id).padStart(5, '0');
  await run('UPDATE qhse_samples SET numero = $1 WHERE id = $2', [numero, s.id]);
  return { ...s, numero };
}

// Catégorie du produit (pour la résolution de spécification par famille).
async function sampleWithCategory(sampleId) {
  return one(
    `SELECT s.*, p.category_id, p.designation AS product_nom, p.format AS product_format,
            COALESCE(p.format, f.libelle) AS format_libelle, ent.code AS entite_code
       FROM qhse_samples s
       LEFT JOIN products p ON p.id = s.product_id
       LEFT JOIN qhse_formats f ON f.id = s.format_id
       LEFT JOIN entities ent ON ent.id = s.entity_id WHERE s.id = $1`, [sampleId]);
}

async function getSampleDetail(id) {
  const sample = await sampleWithCategory(id);
  if (!sample) return null;
  const analyses = await all(
    `SELECT a.*, t.libelle AS type_libelle, e.prenom AS tech_prenom, e.nom AS tech_nom
       FROM qhse_analyses a
       JOIN qhse_analysis_types t ON t.id = a.analysis_type_id
       LEFT JOIN employees e ON e.id = a.technicien_id
      WHERE a.sample_id = $1 ORDER BY a.created_at`, [id]);
  return { ...sample, analyses };
}

// ---- Analyses -------------------------------------------------------------------------------
// Crée une analyse et pré-crée une ligne de résultat (vide) par paramètre actif de ce type, pour
// que la grille de saisie soit prête.
async function createAnalysis(user, b) {
  if (!b.sample_id || !b.analysis_type_id) throw httpError(400, 'Échantillon et type requis.');
  // L'analyse hérite de l'entité de son échantillon (pour le filtrage du tableau de bord).
  const parent = await one('SELECT entity_id FROM qhse_samples WHERE id = $1', [b.sample_id]);
  const a = await one(
    `INSERT INTO qhse_analyses (sample_id, analysis_type_id, technicien_id, date_analyse, entity_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [b.sample_id, b.analysis_type_id, b.technicien_id || null, b.date_analyse || null, parent ? parent.entity_id : null, user.id]
  );
  const params = await all('SELECT id, type_resultat FROM qhse_parameters WHERE analysis_type_id = $1 AND actif = true ORDER BY ordre, libelle', [b.analysis_type_id]);
  for (const p of params) {
    // Nature par défaut selon le type de paramètre : numérique → « Quantitatif » ; sinon « Qualitatif ».
    const flag = p.type_resultat === 'numerique' ? 'quantitatif' : 'qualitatif';
    await run('INSERT INTO qhse_results (analysis_id, parameter_id, result_flag) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [a.id, p.id, flag]);
  }
  return getAnalysisDetail(a.id);
}

async function getAnalysisDetail(id) {
  const a = await one(
    `SELECT a.*, t.libelle AS type_libelle, t.code AS type_code
       FROM qhse_analyses a JOIN qhse_analysis_types t ON t.id = a.analysis_type_id WHERE a.id = $1`, [id]);
  if (!a) return null;
  const sample = await sampleWithCategory(a.sample_id);
  // Résultats enrichis de la spécification résolue (seuils / critère), pour afficher la colonne
  // « Critère » à l'écran comme sur le bulletin (spec_id figé si validé, sinon spéc en vigueur).
  const results = await resultsWithSpec(id, sample);
  return { ...a, sample, results };
}

// Conclusion par défaut, dérivée du verdict global (retour métier : bloc de conclusion du bulletin).
// Utilisée à la validation quand le laboratoire n'a pas saisi de conclusion manuelle.
function defaultConclusion(verdict) {
  switch (verdict) {
    case 'conforme': return 'Produit CONFORME aux spécifications.';
    case 'non_conforme': return 'Produit NON CONFORME aux spécifications.';
    case 'en_attente': return 'Analyse en attente de résultats complémentaires.';
    default: return 'Aucune spécification applicable : conformité non statuée.';
  }
}
// Une conclusion est « automatique » si elle est vide ou si elle correspond à l'un des textes
// standard : dans ce cas elle doit suivre le verdict (y compris après réouverture + revalidation).
// Seule une conclusion réellement rédigée par le laboratoire est préservée.
const AUTO_CONCLUSIONS = ['conforme', 'non_conforme', 'en_attente', 'sans_spec'].map(defaultConclusion);
function isAutoConclusion(text) {
  const t = (text || '').trim();
  return t === '' || AUTO_CONCLUSIONS.includes(t);
}

// Enregistre/ met à jour les résultats et recalcule la conformité (sans figer la version de spéc :
// le figeage a lieu à la validation). Bloqué si l'analyse est déjà validée.
async function saveResults(user, analysisId, body) {
  const rows = (body && body.results) || [];
  const a = await one('SELECT * FROM qhse_analyses WHERE id = $1', [analysisId]);
  if (!a) throw httpError(404, 'Analyse introuvable.');
  if (a.statut === 'valide') throw httpError(409, 'Analyse déjà validée : non modifiable.');
  const sample = await sampleWithCategory(a.sample_id);
  const conformites = [];
  for (const row of rows || []) {
    const spec = await resolveSpec(row.parameter_id, sample);
    const conf = conformiteResultat(row, spec);
    conformites.push(conf);
    await run(
      `UPDATE qhse_results SET valeur_num = $1, valeur_text = $2, result_flag = $3, observation = $4, conformite = $5
        WHERE analysis_id = $6 AND parameter_id = $7`,
      [row.valeur_num === '' || row.valeur_num == null ? null : row.valeur_num,
        row.valeur_text || null, row.result_flag || 'quantitatif', row.observation || null, conf,
        analysisId, row.parameter_id]
    );
  }
  // Conclusion : texte libre facultatif (laissé tel quel ; '' efface, undefined conserve).
  const hasConclusion = body && Object.prototype.hasOwnProperty.call(body, 'conclusion');
  if (hasConclusion) {
    await run('UPDATE qhse_analyses SET conclusion = $1 WHERE id = $2',
      [body.conclusion && String(body.conclusion).trim() ? String(body.conclusion).trim() : null, analysisId]);
  }
  await run('UPDATE qhse_analyses SET statut = $1, conformite = $2 WHERE id = $3',
    ['saisi', conformiteGlobale(conformites), analysisId]);
  return getAnalysisDetail(analysisId);
}

// Validation : fige la version de spécification utilisée (spec_id) pour chaque résultat et verrouille.
async function validateAnalysis(user, analysisId) {
  const a = await one('SELECT * FROM qhse_analyses WHERE id = $1', [analysisId]);
  if (!a) throw httpError(404, 'Analyse introuvable.');
  if (a.statut === 'valide') throw httpError(409, 'Analyse déjà validée.');
  const sample = await sampleWithCategory(a.sample_id);
  const results = await all('SELECT * FROM qhse_results WHERE analysis_id = $1', [analysisId]);
  const conformites = [];
  for (const r of results) {
    const spec = await resolveSpec(r.parameter_id, sample);
    const conf = conformiteResultat(r, spec);
    conformites.push(conf);
    await run('UPDATE qhse_results SET conformite = $1, spec_id = $2 WHERE id = $3', [conf, spec ? spec.id : null, r.id]);
  }
  const verdict = conformiteGlobale(conformites);
  // Conclusion auto qui SUIT le verdict (retour métier : un résultat hors critère ⇒ NON CONFORME et
  // la conclusion suit). Une conclusion réellement rédigée par le labo est préservée ; une conclusion
  // auto (vide ou texte standard, ex. après réouverture) est régénérée depuis le verdict courant.
  const conclusion = isAutoConclusion(a.conclusion) ? defaultConclusion(verdict) : a.conclusion;
  await run(
    `UPDATE qhse_analyses SET statut = 'valide', conformite = $1, validated_by = $2, validated_at = now(), conclusion = $3 WHERE id = $4`,
    [verdict, user.id, conclusion, analysisId]
  );
  // Automatisme « par lot » : décision de libération ou ouverture de NC selon le verdict global de
  // l'échantillon. Convenance — ne doit jamais faire échouer la validation elle-même.
  let auto = null;
  try { auto = await autoDecideLot(user, a.sample_id); }
  catch (e) { console.error('[qhse] décision automatique du lot échouée :', e.message); }
  const detail = await getAnalysisDetail(analysisId);
  return auto ? { ...detail, auto } : detail;
}

// ---- Automatisme analyse → libération / non-conformité (décision par lot) --------------------
// Déclenché à chaque validation. Ne statue que lorsque TOUTES les analyses de l'échantillon sont
// validées : tout conforme → libération auto du lot de stock correspondant ; au moins une non
// conforme → NC auto. Un verdict mixte (sans spéc / en attente, sans non-conformité) est laissé à
// la décision manuelle. Jamais de doublon, jamais d'écrasement d'une décision manuelle.
async function autoDecideLot(user, sampleId) {
  const sample = await one('SELECT * FROM qhse_samples WHERE id = $1', [sampleId]);
  if (!sample) return null;
  const analyses = await all('SELECT id, statut, conformite FROM qhse_analyses WHERE sample_id = $1', [sampleId]);
  if (!analyses.length) return null;
  if (analyses.some(x => x.statut !== 'valide')) return null;            // on attend toutes les analyses
  const verdicts = analyses.map(x => x.conformite);
  if (verdicts.includes('non_conforme')) return autoCreateNC(user, sample, analyses);
  if (verdicts.every(v => v === 'conforme')) return autoReleaseLot(user, sample, analyses);
  return null;                                                           // mixte → décision manuelle
}

// Lot de stock correspondant à l'échantillon (même produit + même n° de lot). null si aucun.
async function matchStockLot(sample) {
  if (!sample.product_id || !sample.numero_lot) return null;
  return one(
    `SELECT id, numero_lot FROM stock_lots WHERE product_id = $1 AND numero_lot = $2
      ORDER BY created_at DESC LIMIT 1`,
    [sample.product_id, sample.numero_lot]
  );
}

async function autoCreateNC(user, sample, analyses) {
  const existing = await one(
    `SELECT id, numero FROM qhse_nonconformities WHERE sample_id = $1 AND origine = 'auto' LIMIT 1`,
    [sample.id]);
  if (existing) return { type: 'nc_exists', numero: existing.numero };   // déjà ouverte / traitée
  const bad = await all(
    `SELECT t.libelle AS type_libelle, p.libelle AS param, p.unite, r.valeur_num, r.valeur_text
       FROM qhse_results r
       JOIN qhse_analyses a ON a.id = r.analysis_id
       JOIN qhse_analysis_types t ON t.id = a.analysis_type_id
       JOIN qhse_parameters p ON p.id = r.parameter_id
      WHERE a.sample_id = $1 AND r.conformite = 'non_conforme'
      ORDER BY t.libelle, p.ordre, p.libelle`, [sample.id]);
  const lignes = bad.map(x => {
    const val = x.valeur_num != null ? `${x.valeur_num}${x.unite ? ' ' + x.unite : ''}` : (x.valeur_text || '');
    return `• ${x.type_libelle} — ${x.param}${val ? ' : ' + val : ''}`;
  });
  const description =
    `Non-conformité détectée automatiquement au laboratoire (échantillon ${sample.numero || '?'}` +
    `${sample.numero_lot ? ', lot ' + sample.numero_lot : ''}).\n` +
    `Paramètres hors spécification :\n${lignes.join('\n') || '—'}`;
  const ncAnalysis = analyses.find(x => x.conformite === 'non_conforme');
  const lot = await matchStockLot(sample);
  const nc = await ncService.createNC(user, {
    date_detection: new Date().toISOString().slice(0, 10),
    source: 'labo',
    business_unit_id: sample.business_unit_id,
    entity_id: sample.entity_id,
    product_id: sample.product_id,
    format_id: sample.format_id,
    numero_lot: sample.numero_lot,
    sample_id: sample.id,
    analysis_id: ncAnalysis ? ncAnalysis.id : null,
    stock_lot_id: lot ? lot.id : null,
    description,
    origine: 'auto',
  });
  return { type: 'nc_created', numero: nc.numero, nc_id: nc.id };
}

async function autoReleaseLot(user, sample, analyses) {
  const anaId = analyses.length ? analyses[analyses.length - 1].id : null;
  const today = new Date().toISOString().slice(0, 10);
  const lot = await matchStockLot(sample);
  if (lot) {
    // Lot présent dans le Stock : libération tracée + statut qualité appliqué sur stock_lots.
    const decisions = await all('SELECT origine FROM qhse_lot_releases WHERE stock_lot_id = $1', [lot.id]);
    if (decisions.some(d => d.origine !== 'auto')) return { type: 'release_manual_exists' };  // décision manuelle → intacte
    if (decisions.some(d => d.origine === 'auto')) return { type: 'release_exists' };          // déjà libéré auto
    await liberationService.createRelease(user, {
      stock_lot_id: lot.id,
      decision: 'libere',
      motif: `Libération automatique — toutes les analyses de l'échantillon ${sample.numero || ''} sont conformes.`,
      date_decision: today,
      analysis_id: anaId,
      origine: 'auto',
    });
    return { type: 'released', lot: lot.numero_lot };
  }
  // Lot analysé ABSENT du Stock : on enregistre quand même la libération (produit + n° lot), sans
  // toucher au stock. Elle apparaît ainsi dans le volet « Libération des lots ».
  if (!sample.product_id || !sample.numero_lot) return { type: 'release_no_lot' };
  const existing = await one(
    `SELECT id FROM qhse_lot_releases WHERE sample_id = $1 AND origine = 'auto' LIMIT 1`, [sample.id]);
  if (existing) return { type: 'release_exists' };
  await liberationService.createRelease(user, {
    product_id: sample.product_id,
    numero_lot: sample.numero_lot,
    sample_id: sample.id,
    decision: 'libere',
    motif: `Libération automatique — toutes les analyses de l'échantillon ${sample.numero || ''} sont conformes (lot analysé hors stock).`,
    date_decision: today,
    analysis_id: anaId,
    origine: 'auto',
  });
  return { type: 'released_offstock', lot: sample.numero_lot };
}

// Réouverture (dé-validation) d'une analyse validée, pour correction. Réservée au niveau édition
// (voir routes). Repasse en « saisi » et efface la traçabilité de validation ; les résultats saisis
// sont conservés et redeviennent modifiables. Une nouvelle validation re-figera les spécifications.
async function reopenAnalysis(user, analysisId) {
  const a = await one('SELECT statut FROM qhse_analyses WHERE id = $1', [analysisId]);
  if (!a) throw httpError(404, 'Analyse introuvable.');
  if (a.statut !== 'valide') throw httpError(400, "L'analyse n'est pas validée.");
  await run(`UPDATE qhse_analyses SET statut = 'saisi', validated_by = NULL, validated_at = NULL WHERE id = $1`, [analysisId]);
  return getAnalysisDetail(analysisId);
}

// ---- Sections opératoires microbiologie (suspension mère, milieux, incubation) ---------------
const boolOrNull = v => (v === '' || v == null ? null : (v === true || v === 'true'));

async function getMicroOps(analysisId) {
  const operations = await one('SELECT * FROM qhse_micro_operations WHERE analysis_id = $1', [analysisId]);
  const media = await all('SELECT * FROM qhse_micro_media WHERE analysis_id = $1 ORDER BY ordre, id', [analysisId]);
  const incubations = await all('SELECT * FROM qhse_micro_incubations WHERE analysis_id = $1 ORDER BY ordre, id', [analysisId]);
  return { operations: operations || null, media, incubations };
}

async function saveMicroOps(user, analysisId, b) {
  const a = await one('SELECT statut FROM qhse_analyses WHERE id = $1', [analysisId]);
  if (!a) throw httpError(404, 'Analyse introuvable.');
  if (a.statut === 'valide') throw httpError(409, 'Analyse déjà validée : non modifiable.');
  const o = b.operations || {};
  await run(
    `INSERT INTO qhse_micro_operations (analysis_id, facteur_dilution, type_diluant, suspension_tech, suspension_date, notes)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (analysis_id) DO UPDATE SET facteur_dilution=$2, type_diluant=$3, suspension_tech=$4, suspension_date=$5, notes=$6`,
    [analysisId, o.facteur_dilution || null, o.type_diluant || null, o.suspension_tech || null, o.suspension_date || null, o.notes || null]
  );
  await run('DELETE FROM qhse_micro_media WHERE analysis_id = $1', [analysisId]);
  let i = 0;
  for (const m of (b.media || [])) {
    await run(
      `INSERT INTO qhse_micro_media (analysis_id, culture_media_id, pesee, ph_ok, repartition, chauffage_ok, autoclavage_ok, controle_ok, date_prep, preparateur, lot_milieu, ordre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [analysisId, m.culture_media_id || null, m.pesee || null, boolOrNull(m.ph_ok), m.repartition || null,
        boolOrNull(m.chauffage_ok), boolOrNull(m.autoclavage_ok), boolOrNull(m.controle_ok), m.date_prep || null,
        m.preparateur || null, m.lot_milieu || null, i++]
    );
  }
  await run('DELETE FROM qhse_micro_incubations WHERE analysis_id = $1', [analysisId]);
  i = 0;
  for (const inc of (b.incubations || [])) {
    await run(
      `INSERT INTO qhse_micro_incubations (analysis_id, germ_id, germ_libre, temperature, duree, oxygenation, equipement, debut, fin, lot_bp, technicien, ordre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [analysisId, inc.germ_id || null, inc.germ_libre || null, inc.temperature || null, inc.duree || null,
        inc.oxygenation || null, inc.equipement || null, inc.debut || null, inc.fin || null, inc.lot_bp || null,
        inc.technicien || null, i++]
    );
  }
  return getMicroOps(analysisId);
}

// Résultats d'une analyse enrichis de la spécification (critère). spec_id figé à la validation ;
// sinon on résout la spéc en vigueur (bulletin provisoire). Partagé bulletin unitaire / certificat.
async function resultsWithSpec(analysisId, sampleCtx) {
  const results = await all(
    `SELECT r.*, p.libelle AS param_libelle, p.unite, p.type_resultat, p.ordre, p.methode, p.precision_decimales,
            sp.seuil_min, sp.seuil_max, sp.critere
       FROM qhse_results r
       JOIN qhse_parameters p ON p.id = r.parameter_id
       LEFT JOIN qhse_specifications sp ON sp.id = r.spec_id
      WHERE r.analysis_id = $1 ORDER BY p.ordre, p.libelle`, [analysisId]);
  for (const r of results) {
    if (r.spec_id == null) {
      const spec = await resolveSpec(r.parameter_id, sampleCtx);
      if (spec) { r.seuil_min = spec.seuil_min; r.seuil_max = spec.seuil_max; r.critere = spec.critere; }
    }
  }
  return results;
}

// Données complètes d'une analyse pour le bulletin PDF (noms résolus).
async function getAnalysisForPdf(id) {
  const a = await one(
    `SELECT a.*, t.libelle AS type_libelle,
            e.prenom AS tech_prenom, e.nom AS tech_nom,
            vu.prenom AS val_prenom, vu.nom AS val_nom
       FROM qhse_analyses a
       JOIN qhse_analysis_types t ON t.id = a.analysis_type_id
       LEFT JOIN employees e ON e.id = a.technicien_id
       LEFT JOIN users vu ON vu.id = a.validated_by
      WHERE a.id = $1`, [id]);
  if (!a) return null;
  const sample = await one(
    `SELECT s.*, p.designation AS product_nom, COALESCE(p.format, f.libelle) AS format_libelle
       FROM qhse_samples s
       LEFT JOIN products p ON p.id = s.product_id
       LEFT JOIN qhse_formats f ON f.id = s.format_id
      WHERE s.id = $1`, [a.sample_id]);
  const sampleCtx = await sampleWithCategory(a.sample_id);
  const results = await resultsWithSpec(id, sampleCtx);
  return {
    analysis: a, sample, results,
    techNom: a.tech_prenom ? `${a.tech_prenom} ${a.tech_nom}` : null,
    validatorNom: a.val_prenom ? `${a.val_prenom} ${a.val_nom}` : null,
  };
}

// Certificat consolidé PAR ÉCHANTILLON : regroupe toutes les analyses VALIDÉES de l'échantillon en
// un seul document (une section par type d'analyse). null si l'échantillon n'existe pas ;
// { empty:true } s'il n'a aucune analyse validée. Conclusion = verdict global du lot.
async function getSampleCertificate(sampleId) {
  const sample = await one(
    `SELECT s.*, p.designation AS product_nom, COALESCE(p.format, f.libelle) AS format_libelle, ent.code AS entite_code
       FROM qhse_samples s
       LEFT JOIN products p ON p.id = s.product_id
       LEFT JOIN qhse_formats f ON f.id = s.format_id
       LEFT JOIN entities ent ON ent.id = s.entity_id
      WHERE s.id = $1`, [sampleId]);
  if (!sample) return null;
  const analyses = await all(
    `SELECT a.*, t.libelle AS type_libelle, t.ordre AS type_ordre,
            e.prenom AS tech_prenom, e.nom AS tech_nom,
            vu.prenom AS val_prenom, vu.nom AS val_nom
       FROM qhse_analyses a
       JOIN qhse_analysis_types t ON t.id = a.analysis_type_id
       LEFT JOIN employees e ON e.id = a.technicien_id
       LEFT JOIN users vu ON vu.id = a.validated_by
      WHERE a.sample_id = $1 AND a.statut = 'valide'
      ORDER BY t.ordre, t.libelle`, [sampleId]);
  if (!analyses.length) return { empty: true };
  // Ordre des sections sur le certificat : Organoleptique → Physico-Chimique → Microbiologique
  // (demande métier). Détection par mot-clé, robuste au libellé exact ; les autres types suivent,
  // en conservant l'ordre du référentiel (tri stable).
  analyses.sort((x, y) => certSectionRank(x.type_libelle) - certSectionRank(y.type_libelle));
  const sampleCtx = await sampleWithCategory(sampleId);
  const sections = [];
  const verdicts = [];
  const techs = new Set();
  let lastValidatedAt = null, validatorNom = null;
  for (const a of analyses) {
    const results = await resultsWithSpec(a.id, sampleCtx);
    sections.push({ titre: a.type_libelle, results });
    verdicts.push(a.conformite);
    if (a.tech_prenom) techs.add(`${a.tech_prenom} ${a.tech_nom}`);
    if (a.validated_at && (!lastValidatedAt || a.validated_at > lastValidatedAt)) {
      lastValidatedAt = a.validated_at;
      validatorNom = a.val_prenom ? `${a.val_prenom} ${a.val_nom}` : null;
    }
  }
  const globalConformite = conformiteGlobale(verdicts);
  // Conclusion du certificat : conclusion manuelle reprise si une seule analyse en porte une de non
  // standard, sinon verdict global. On garde simple : verdict global du lot.
  const conclusion = defaultConclusion(globalConformite);
  return {
    sample, sections, globalConformite, conclusion,
    techNom: techs.size ? [...techs].join(', ') : null,
    validatorNom, validatedAt: lastValidatedAt,
  };
}

// Rang d'une section du certificat selon son type d'analyse (0 = en tête). Insensible à la casse et
// aux accents ; les types non listés passent en fin (99), dans l'ordre du référentiel.
function certSectionRank(libelle) {
  const s = String(libelle || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (s.includes('organolept')) return 0;
  if (s.includes('physico')) return 1;
  if (s.includes('micro')) return 2;
  return 99;
}

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

module.exports = {
  listSamples, createSample, getSampleDetail, deleteSample,
  createAnalysis, getAnalysisDetail, saveResults, validateAnalysis, reopenAnalysis, getAnalysisForPdf,
  getSampleCertificate, getMicroOps, saveMicroOps,
};
