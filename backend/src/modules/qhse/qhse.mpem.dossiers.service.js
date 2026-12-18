// Volet A — dossiers de qualification des nouveaux fournisseurs / références.
const { all, one, run, withTransaction } = require('../../db');

// Calcul automatique de la conformité d'un résultat vis-à-vis de son critère figé.
// Numérique / dénombrement / cinétique et présence-absence sont décidés automatiquement ;
// les résultats qualitatifs (texte / dimension / fonctionnel) gardent le verdict saisi
// manuellement (ou « à vérifier » par défaut).
function conformite(r) {
  const hasNum = r.resultat_valeur !== null && r.resultat_valeur !== undefined && r.resultat_valeur !== '';
  const hasTxt = r.resultat_texte !== null && r.resultat_texte !== undefined && r.resultat_texte !== '';
  if (!hasNum && !hasTxt) return 'non_realise';
  const type = r.type_resultat;
  if (['numerique', 'denombrement', 'cinetique'].includes(type) && hasNum) {
    const v = Number(r.resultat_valeur);
    const tol = Number(r.tolerance) || 0;
    const num = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
    const cible = num(r.valeur_cible), min = num(r.valeur_min), max = num(r.valeur_max);
    switch (r.comparateur) {
      case 'le': return max != null ? (v <= max + tol ? 'conforme' : 'non_conforme') : 'a_verifier';
      case 'ge': return min != null ? (v >= min - tol ? 'conforme' : 'non_conforme') : 'a_verifier';
      case 'range': {
        if (min == null && max == null) return 'a_verifier';
        const okMin = min == null || v >= min - tol;
        const okMax = max == null || v <= max + tol;
        return okMin && okMax ? 'conforme' : 'non_conforme';
      }
      case 'eq': return cible != null ? (Math.abs(v - cible) <= tol ? 'conforme' : 'non_conforme') : 'a_verifier';
      default:
        // Comparateur non défini ('na') : si une valeur d'acceptation a été saisie, on la prend
        // en compte (cible → égalité ± tolérance ; min/max → plage) ; sinon verdict manuel.
        if (cible != null) return Math.abs(v - cible) <= tol ? 'conforme' : 'non_conforme';
        if (min != null || max != null) {
          const okMin = min == null || v >= min - tol;
          const okMax = max == null || v <= max + tol;
          return okMin && okMax ? 'conforme' : 'non_conforme';
        }
        return 'a_verifier';
    }
  }
  if (type === 'presence_absence') {
    if (!r.comparateur) return 'a_verifier';
    return (r.resultat_texte || '').toLowerCase() === r.comparateur ? 'conforme' : 'non_conforme';
  }
  return r.conformite || 'a_verifier'; // qualitatif : verdict manuel
}

const EDITABLE = [
  'business_unit_id', 'supplier_id', 'fabricant_reel', 'pays_origine', 'categorie',
  'article_id', 'designation', 'code_article', 'motif', 'date_demande', 'observations',
  'criticite_id', 'date_reception', 'recu_par', 'quantite_recue', 'unite_echantillon',
  'numero_lot_echantillon', 'etat_echantillon', 'code_echantillon',
  'date_production', 'date_expiration', 'reference_produit', 'type_echantillon',
  'conclusion', 'conclusion_commentaire',
  'essai_requis', 'essai_statut', 'essai_conclusion', 'essai_note',
  'decision_finale', 'decision_note', 'statut',
];

const nn = (v) => (v === '' || v === undefined ? null : v);

const SELECT_LIST = `
  SELECT d.*, s.nom AS supplier_nom, b.nom AS bu_nom,
         a.designation AS article_designation, c.libelle AS criticite_libelle
    FROM qhse_mpem_dossiers d
    LEFT JOIN suppliers s ON s.id = d.supplier_id
    LEFT JOIN business_units b ON b.id = d.business_unit_id
    LEFT JOIN qhse_mpem_articles a ON a.id = d.article_id
    LEFT JOIN qhse_mpem_criticite c ON c.id = d.criticite_id`;

async function list({ statut, business_unit_id } = {}) {
  const where = [];
  const vals = [];
  if (statut) { vals.push(statut); where.push(`d.statut = $${vals.length}`); }
  if (business_unit_id) { vals.push(Number(business_unit_id)); where.push(`d.business_unit_id = $${vals.length}`); }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  return all(`${SELECT_LIST}${clause} ORDER BY d.created_at DESC, d.id DESC`, vals);
}

async function get(id) {
  return one(`${SELECT_LIST} WHERE d.id = $1`, [Number(id)]);
}

async function create(body, userId) {
  return withTransaction(async (tx) => {
    const cols = EDITABLE.filter((c) => body[c] !== undefined);
    const vals = cols.map((c) => nn(body[c]));
    const allCols = [...cols, 'created_by'];
    const allVals = [...vals, userId || null];
    const ph = allVals.map((_, i) => `$${i + 1}`).join(', ');
    const row = await tx.one(
      `INSERT INTO qhse_mpem_dossiers (${allCols.join(', ')}) VALUES (${ph}) RETURNING *`,
      allVals
    );
    const upd = await tx.one(
      `UPDATE qhse_mpem_dossiers SET numero = 'QF-' || LPAD(id::text, 5, '0') WHERE id = $1 RETURNING *`,
      [row.id]
    );
    return upd;
  });
}

async function update(id, body, userId) {
  const existing = await one('SELECT * FROM qhse_mpem_dossiers WHERE id = $1', [Number(id)]);
  if (!existing) return null;
  const cols = EDITABLE.filter((c) => body[c] !== undefined);
  const sets = cols.map((c, i) => `${c} = $${i + 1}`);
  const vals = cols.map((c) => nn(body[c]));
  // Horodatage de la décision si une décision finale est posée/modifiée.
  if (body.decision_finale !== undefined && body.decision_finale) {
    sets.push(`decision_par = $${vals.length + 1}`); vals.push(userId || null);
    sets.push('decision_at = now()');
  }
  sets.push('updated_at = now()');
  const row = await one(
    `UPDATE qhse_mpem_dossiers SET ${sets.join(', ')} WHERE id = $${vals.length + 1} RETURNING *`,
    [...vals, Number(id)]
  );
  return row;
}

async function remove(id) {
  await one('DELETE FROM qhse_mpem_dossiers WHERE id = $1 RETURNING id', [Number(id)]);
}

// Charge le plan de contrôle (paramètres d'une spécification) dans le dossier : une ligne de
// résultat par paramètre, critère figé. Remplace les résultats existants.
async function generatePlan(dossierId, specId) {
  return withTransaction(async (tx) => {
    const params = await tx.all(
      `SELECT p.*, u.libelle AS unite_lbl, m.libelle AS methode_lbl
         FROM qhse_mpem_spec_params p
         LEFT JOIN qhse_mpem_unites u ON u.id = p.unite_id
         LEFT JOIN qhse_mpem_methodes m ON m.id = p.methode_id
        WHERE p.spec_id = $1 ORDER BY p.nature, p.ordre, p.id`, [Number(specId)]);
    await tx.run('DELETE FROM qhse_mpem_dossier_resultats WHERE dossier_id = $1', [Number(dossierId)]);
    let ordre = 0;
    for (const p of params) {
      await tx.run(
        `INSERT INTO qhse_mpem_dossier_resultats
           (dossier_id, spec_param_id, ordre, nature, parametre, unite, methode, type_resultat,
            comparateur, valeur_cible, valeur_min, valeur_max, tolerance, valeur_texte_attendue,
            obligatoire, conformite)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'non_realise')`,
        [Number(dossierId), p.id, ordre++, p.nature, p.parametre, p.unite_lbl, p.methode_lbl,
          p.type_resultat, p.comparateur, p.valeur_cible, p.valeur_min, p.valeur_max, p.tolerance,
          p.valeur_texte, p.obligatoire]);
    }
    await tx.run(
      `UPDATE qhse_mpem_dossiers
          SET spec_id = $1,
              statut = CASE WHEN statut IN ('brouillon','en_attente_reception','echantillon_recu')
                            THEN 'en_cours_analyse' ELSE statut END,
              updated_at = now()
        WHERE id = $2`, [Number(specId), Number(dossierId)]);
    return tx.all('SELECT * FROM qhse_mpem_dossier_resultats WHERE dossier_id = $1 ORDER BY nature, ordre, id', [Number(dossierId)]);
  });
}

async function listResultats(dossierId) {
  const rows = await all('SELECT * FROM qhse_mpem_dossier_resultats WHERE dossier_id = $1 ORDER BY nature, ordre, id', [Number(dossierId)]);
  // La conformité est RECALCULÉE à la lecture à partir du critère figé + du résultat saisi : la
  // colonne stockée n'est qu'un cache (mis à jour à l'enregistrement). Garantit un affichage juste
  // (détail + PDF) même pour les dossiers saisis avant la correction du recalcul. Les paramètres
  // qualitatifs conservent leur verdict manuel (conformite() renvoie la valeur stockée).
  return rows.map(r => ({ ...r, conformite: conformite(r) }));
}

async function saveResultats(dossierId, rows) {
  const list = Array.isArray(rows) ? rows : [];
  return withTransaction(async (tx) => {
    for (const r of list) {
      if (!r.id) continue;
      // Le critère d'acceptation est figé en base (snapshot du plan) ; le payload front ne porte
      // que le résultat saisi (+ un verdict manuel pour les paramètres qualitatifs), PAS les
      // champs du critère (type_resultat, comparateur, valeur_cible/min/max…). On recalcule donc
      // la conformité sur la ligne STOCKÉE fusionnée au résultat saisi — sinon la conformité des
      // paramètres numériques / présence-absence ne se recalculait jamais.
      const stored = await tx.one('SELECT * FROM qhse_mpem_dossier_resultats WHERE id=$1 AND dossier_id=$2', [Number(r.id), Number(dossierId)]);
      if (!stored) continue;
      const merged = { ...stored, resultat_valeur: nn(r.resultat_valeur), resultat_texte: nn(r.resultat_texte), conformite: r.conformite };
      const conf = conformite(merged);
      await tx.run(
        `UPDATE qhse_mpem_dossier_resultats
            SET resultat_valeur=$1, resultat_texte=$2, conformite=$3, analyste=$4, date_resultat=$5, observation=$6
          WHERE id=$7 AND dossier_id=$8`,
        [merged.resultat_valeur, merged.resultat_texte, conf, nn(r.analyste), nn(r.date_resultat), nn(r.observation), Number(r.id), Number(dossierId)]);
    }
    await tx.run('UPDATE qhse_mpem_dossiers SET updated_at=now() WHERE id=$1', [Number(dossierId)]);
    return tx.all('SELECT * FROM qhse_mpem_dossier_resultats WHERE dossier_id=$1 ORDER BY nature, ordre, id', [Number(dossierId)]);
  });
}

// Valide les analyses laboratoire : verdict global sur les paramètres obligatoires, puis
// avancement du statut et déclenchement de l'essai industriel selon la criticité (cahier §5.5/5.6).
async function validerAnalyses(dossierId) {
  const d = await one('SELECT * FROM qhse_mpem_dossiers WHERE id=$1', [Number(dossierId)]);
  if (!d) return null;
  // Conformité recalculée à la lecture (critère figé + résultat), cohérente avec l'affichage.
  const rows = (await all('SELECT * FROM qhse_mpem_dossier_resultats WHERE dossier_id=$1', [Number(dossierId)]))
    .map(r => ({ ...r, conformite: conformite(r) }));
  const oblig = rows.filter(r => r.obligatoire !== false);
  let verdict;
  if (oblig.some(r => r.conformite === 'non_conforme')) verdict = 'non_conforme';
  else if (!oblig.length || oblig.some(r => !r.conformite || r.conformite === 'a_verifier' || r.conformite === 'non_realise')) verdict = 'incomplet';
  else verdict = 'conforme';

  let essaiOblig = false;
  if (d.criticite_id) {
    const c = await one('SELECT essai_obligatoire FROM qhse_mpem_criticite WHERE id=$1', [d.criticite_id]);
    essaiOblig = !!(c && c.essai_obligatoire);
  }
  let statut = d.statut, essai_requis = d.essai_requis, essai_statut = d.essai_statut;
  // Conclusion du test labo, calculée automatiquement d'après le verdict (restant modifiable
  // ensuite à la main via le dossier). Verdict incomplet → conclusion inchangée.
  let conclusion = d.conclusion;
  if (verdict === 'conforme') {
    conclusion = 'conforme';
    if (essaiOblig) { statut = 'essai_demande'; essai_requis = true; essai_statut = essai_statut || 'demande'; }
    else { statut = 'conforme_labo'; essai_requis = false; }
  } else if (verdict === 'non_conforme') {
    conclusion = 'non_conforme';
    statut = 'en_attente_complement';
  } else {
    statut = 'en_cours_analyse';
  }
  await run('UPDATE qhse_mpem_dossiers SET statut=$1, essai_requis=$2, essai_statut=$3, conclusion=$4, updated_at=now() WHERE id=$5',
    [statut, essai_requis, essai_statut, conclusion, Number(dossierId)]);
  return { verdict, statut, essai_obligatoire: essaiOblig, conclusion };
}

module.exports = { list, get, create, update, remove, generatePlan, listResultats, saveResultats, validerAnalyses, conformite };
