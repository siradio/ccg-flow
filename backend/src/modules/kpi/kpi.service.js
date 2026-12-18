const { all, one } = require('../../db');

async function getAchatsKpi(businessUnitId = null) {
  // Filtre optionnel par Business Unit (seule SOGUIPAL est multi-BU) : tissé dans chaque requête.
  const bu = businessUnitId ? Number(businessUnitId) : null;
  const p = bu ? [bu] : [];
  const andBu = (col) => (bu ? ` AND ${col} = $1` : '');       // à ajouter à un WHERE existant
  const whereBu = (col) => (bu ? ` WHERE ${col} = $1` : '');   // seule condition

  const prByStatusRows = await all(
    `SELECT status, COUNT(*)::int AS count FROM purchase_requests${whereBu('business_unit_id')} GROUP BY status`, p);
  const prByStatus = Object.fromEntries(prByStatusRows.map(r => [r.status, r.count]));

  const prByEntity = await all(
    `SELECT e.code AS entity_code, COUNT(pr.id)::int AS count
     FROM entities e LEFT JOIN purchase_requests pr ON pr.entity_id = e.id${andBu('pr.business_unit_id')}
     GROUP BY e.code ORDER BY e.code`, p);

  // Répartition des demandes par Business Unit (les entités mono-BU tombent dans « Sans BU »).
  const prByBusinessUnit = await all(
    `SELECT COALESCE(bu.nom, 'Sans BU') AS business_unit, COUNT(pr.id)::int AS count
     FROM purchase_requests pr LEFT JOIN business_units bu ON bu.id = pr.business_unit_id
     ${bu ? 'WHERE pr.business_unit_id = $1' : ''}
     GROUP BY COALESCE(bu.nom, 'Sans BU') ORDER BY count DESC`, p);

  const montantParDevise = await all(
    `SELECT devise, COALESCE(SUM(montant_final), 0)::float AS total
     FROM purchase_requests WHERE status = 'bon_commande_genere'${andBu('business_unit_id')} GROUP BY devise`, p);

  // Taux de refus = part des demandes soumises ayant subi au moins un refus au cours de leur
  // circuit — plus parlant que le seul statut final "rejetee", qui ne survient que si une étape
  // est configurée en "annulation" (par défaut tout refus renvoie au service achat, cf. §3.1).
  const totalSoumises = await one(
    `SELECT COUNT(*)::int AS n FROM purchase_requests WHERE status != 'brouillon'${andBu('business_unit_id')}`, p);
  const refusees = await one(
    `SELECT COUNT(DISTINCT a.purchase_request_id)::int AS n FROM approvals a
     ${bu ? 'JOIN purchase_requests pr ON pr.id = a.purchase_request_id' : ''}
     WHERE a.statut = 'refusee'${andBu('pr.business_unit_id')}`, p);
  const tauxRefus = {
    totalSoumises: totalSoumises.n,
    aSubiUnRefus: refusees.n,
    taux: totalSoumises.n > 0 ? refusees.n / totalSoumises.n : null,
  };

  const delai = await one(
    `SELECT AVG(EXTRACT(EPOCH FROM (po.generated_at - pr.created_at)) / 86400.0)::float AS jours
     FROM purchase_orders po JOIN purchase_requests pr ON pr.id = po.purchase_request_id${whereBu('pr.business_unit_id')}`, p);

  const topFournisseurs = await all(
    `SELECT s.nom AS supplier_nom, po.devise, SUM(po.montant)::float AS total
     FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id
     ${bu ? 'JOIN purchase_requests pr ON pr.id = po.purchase_request_id AND pr.business_unit_id = $1' : ''}
     GROUP BY s.nom, po.devise
     ORDER BY total DESC
     LIMIT 5`, p);

  // Performance par étape de validation vs SLA configuré : temps réel passé = decided_at − created_at
  // (voir migration 034). Le respect du SLA est calculé ligne par ligne contre le SLA de la version
  // d'étape concernée ; on n'agrège que les validations réellement décidées.
  const slaRows = await all(
    `SELECT ws.code, ws.nom, MIN(ws.ordre) AS ordre, MAX(ws.sla_jours)::int AS sla_jours,
            COUNT(*)::int AS n,
            AVG(EXTRACT(EPOCH FROM (a.decided_at - a.created_at)) / 86400.0)::float AS delai_moyen_jours,
            COUNT(*) FILTER (
              WHERE ws.sla_jours IS NOT NULL AND (a.decided_at - a.created_at) <= (ws.sla_jours * INTERVAL '1 day')
            )::int AS n_dans_sla,
            COUNT(*) FILTER (WHERE ws.sla_jours IS NOT NULL)::int AS n_avec_sla
     FROM approvals a
     JOIN workflow_steps ws ON ws.id = a.workflow_step_id
     ${bu ? 'JOIN purchase_requests pr ON pr.id = a.purchase_request_id AND pr.business_unit_id = $1' : ''}
     WHERE a.decided_at IS NOT NULL AND a.statut <> 'en_attente'
       -- Exclut les validations d'avant la mise en service du SLA : leur created_at a été posé par
       -- défaut à la date de migration (postérieure à leur decided_at), ce qui donnerait un délai
       -- négatif. On ne mesure que les validations dont le cycle complet est postérieur.
       AND a.decided_at >= a.created_at
     GROUP BY ws.code, ws.nom
     ORDER BY ordre`, p);
  const slaParEtape = slaRows.map(r => ({
    code: r.code,
    nom: r.nom,
    sla_jours: r.sla_jours,
    n: r.n,
    delaiMoyenJours: r.delai_moyen_jours,
    tauxRespectSla: r.n_avec_sla > 0 ? r.n_dans_sla / r.n_avec_sla : null,
  }));

  // Réception : part des bons de commande générés confirmés reçus par le demandeur.
  const rec = await one(
    `SELECT COUNT(*)::int AS bc_generes, COUNT(*) FILTER (WHERE receptionnee)::int AS receptionnees
     FROM purchase_requests WHERE status = 'bon_commande_genere'${andBu('business_unit_id')}`, p);
  const reception = {
    bcGeneres: rec.bc_generes,
    receptionnees: rec.receptionnees,
    taux: rec.bc_generes > 0 ? rec.receptionnees / rec.bc_generes : null,
  };

  return {
    prByStatus,
    prByEntity,
    prByBusinessUnit,
    montantParDevise,
    tauxRefus,
    reception,
    delaiMoyenJours: delai.jours,
    topFournisseurs,
    slaParEtape,
  };
}

async function getRhKpi({ inclureInactifs = false, inclureStagiaires = false } = {}) {
  // Mixité H/F — population paramétrable (demande RH) :
  //  • par défaut : seulement les actifs, stagiaires EXCLUS ;
  //  • « inclure les inactifs » ajoute le statut 'inactif' (les 'sorti' restent toujours exclus) ;
  //  • « inclure les stagiaires » lève l'exclusion du type de contrat 'Stage'.
  // `type_contrat IS DISTINCT FROM 'Stage'` garde les contrats non renseignés (NULL).
  const statutClause = inclureInactifs ? `IN ('actif', 'inactif')` : `= 'actif'`;
  const sexeWhere = (a) => `${a}.statut ${statutClause}`
    + (inclureStagiaires ? '' : ` AND ${a}.type_contrat IS DISTINCT FROM 'Stage'`);
  const effectifParStatutRows = await all('SELECT statut, COUNT(*)::int AS count FROM employees GROUP BY statut');
  const effectifParStatut = Object.fromEntries(effectifParStatutRows.map(r => [r.statut, r.count]));

  const effectifParBusinessUnit = await all(
    `SELECT COALESCE(bu.nom, 'Sans BU') AS business_unit, COUNT(e.id)::int AS count
     FROM employees e LEFT JOIN business_units bu ON bu.id = e.business_unit_id
     WHERE e.statut = 'actif'
     GROUP BY bu.nom ORDER BY count DESC`
  );

  const effectifParEntite = await all(
    `SELECT ent.code AS entity_code, COUNT(e.id)::int AS count
     FROM entities ent LEFT JOIN employees e ON e.entity_id = ent.id AND e.statut = 'actif'
     GROUP BY ent.code ORDER BY ent.code`
  );

  const effectifParContratRows = await all(
    `SELECT COALESCE(type_contrat, 'Non renseigné') AS type_contrat, COUNT(*)::int AS count
     FROM employees WHERE statut = 'actif' GROUP BY type_contrat`
  );
  const effectifParContrat = Object.fromEntries(effectifParContratRows.map(r => [r.type_contrat, r.count]));

  const anciennete = await one(
    `SELECT AVG(EXTRACT(YEAR FROM AGE(CURRENT_DATE, date_embauche)))::float AS annees
     FROM employees WHERE statut = 'actif' AND date_embauche IS NOT NULL`
  );

  // Mixité H/F (demande RH) : global, par entité et par business unit — sur l'effectif actif.
  const sexeGlobalRows = await all(
    `SELECT COALESCE(e.sexe, 'inconnu') AS sexe, COUNT(*)::int AS count
     FROM employees e WHERE ${sexeWhere('e')} GROUP BY COALESCE(e.sexe, 'inconnu')`
  );
  const g = Object.fromEntries(sexeGlobalRows.map(r => [r.sexe, r.count]));
  const repartitionSexe = { H: g.H || 0, F: g.F || 0, inconnu: g.inconnu || 0 };

  const sexeParEntite = await all(
    `SELECT ent.code AS entity_code,
            COUNT(*) FILTER (WHERE e.sexe = 'H')::int AS h,
            COUNT(*) FILTER (WHERE e.sexe = 'F')::int AS f,
            COUNT(*) FILTER (WHERE e.sexe IS NULL)::int AS inconnu,
            COUNT(e.id)::int AS total
     FROM entities ent LEFT JOIN employees e ON e.entity_id = ent.id AND ${sexeWhere('e')}
     GROUP BY ent.code ORDER BY ent.code`
  );

  const sexeParBu = await all(
    `SELECT COALESCE(bu.nom, 'Sans BU') AS business_unit,
            COUNT(*) FILTER (WHERE e.sexe = 'H')::int AS h,
            COUNT(*) FILTER (WHERE e.sexe = 'F')::int AS f,
            COUNT(*) FILTER (WHERE e.sexe IS NULL)::int AS inconnu,
            COUNT(e.id)::int AS total
     FROM employees e LEFT JOIN business_units bu ON bu.id = e.business_unit_id
     WHERE ${sexeWhere('e')}
     GROUP BY bu.nom ORDER BY total DESC`
  );

  // Anniversaires à venir dans les 14 prochains jours (demande RH) — effectif actif.
  // « prochain » = prochaine occurrence de l'anniversaire : si le jour/mois est déjà passé cette
  // année, on bascule à l'année suivante (gère ainsi la bascule décembre → janvier). L'ajout d'une
  // année à un 29 février est ramené au 28 février par PostgreSQL (pas d'erreur de date).
  const anniversairesProchains = await all(
    `WITH anniv AS (
       SELECT e.prenom, e.nom, e.date_naissance, ent.code AS entity_code,
              COALESCE(bu.nom, '—') AS business_unit,
              (CASE WHEN to_char(e.date_naissance, 'MMDD') >= to_char(CURRENT_DATE, 'MMDD')
                    THEN e.date_naissance + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM e.date_naissance)) * INTERVAL '1 year')
                    ELSE e.date_naissance + ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM e.date_naissance) + 1) * INTERVAL '1 year')
               END)::date AS prochain
       FROM employees e
       JOIN entities ent ON ent.id = e.entity_id
       LEFT JOIN business_units bu ON bu.id = e.business_unit_id
       WHERE e.statut = 'actif' AND e.date_naissance IS NOT NULL
     )
     SELECT prenom, nom, date_naissance, entity_code, business_unit, prochain,
            (prochain - CURRENT_DATE)::int AS jours,
            (EXTRACT(YEAR FROM AGE(prochain, date_naissance)))::int AS age
     FROM anniv
     WHERE prochain BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '14 days'
     ORDER BY prochain, nom`
  );

  return {
    effectifParStatut,
    effectifParBusinessUnit,
    effectifParEntite,
    effectifParContrat,
    ancienneteMoyenne: anciennete.annees,
    repartitionSexe,
    sexeParEntite,
    sexeParBu,
    anniversairesProchains,
  };
}

async function getStockKpi() {
  // Refonte Stock : le stock actuel se DÉRIVE du grand livre de mouvements (source de vérité),
  // Σ entrées − Σ sorties par produit sur les mouvements validés. `date_stock` = date du dernier
  // mouvement du produit (pour l'affichage). Remplace l'ancienne lecture de stock_entries.
  const balCte = `
    SELECT ml.product_id,
           SUM(CASE t.sens WHEN 'entree' THEN ml.quantite WHEN 'sortie' THEN -ml.quantite ELSE 0 END)::float AS qty,
           MAX(m.date_mouvement) AS last_date
    FROM stock_ledger_lines ml
    JOIN stock_ledger m ON m.id = ml.movement_id
    JOIN stock_movement_types t ON t.id = m.type_id
    WHERE m.statut = 'valide'
    GROUP BY ml.product_id
  `;

  const stockParBu = await all(
    `WITH bal AS (${balCte})
     SELECT bu.id AS business_unit_id, bu.nom AS business_unit, COALESCE(SUM(bal.qty), 0)::float AS total
     FROM business_units bu
     JOIN products p ON p.business_unit_id = bu.id AND p.actif = true
     LEFT JOIN bal ON bal.product_id = p.id
     GROUP BY bu.id, bu.nom
     ORDER BY bu.nom`
  );

  const stockGlobal = stockParBu.reduce((sum, r) => sum + r.total, 0);

  const produitsSuivis = await one(`SELECT COUNT(*)::int AS n FROM (${balCte}) bal`);

  const rupture = await all(
    `WITH bal AS (${balCte})
     SELECT p.id AS product_id, p.code, p.designation, bu.nom AS business_unit, bal.last_date AS date_stock
     FROM bal
     JOIN products p ON p.id = bal.product_id
     JOIN business_units bu ON bu.id = p.business_unit_id
     WHERE bal.qty <= 0
     ORDER BY bu.nom, p.designation`
  );

  const seuilBas = await all(
    `WITH bal AS (${balCte})
     SELECT p.id AS product_id, p.code, p.designation, bu.nom AS business_unit,
            bal.qty AS quantite, p.seuil_alerte_stock, bal.last_date AS date_stock
     FROM bal
     JOIN products p ON p.id = bal.product_id
     JOIN business_units bu ON bu.id = p.business_unit_id
     WHERE p.seuil_alerte_stock IS NOT NULL AND bal.qty > 0 AND bal.qty < p.seuil_alerte_stock
     ORDER BY bu.nom, p.designation`
  );

  return {
    stockParBu,
    stockGlobal,
    produitsSuivis: produitsSuivis.n,
    rupture,
    seuilBas,
  };
}

// Indicateurs QHSE pour le tableau de bord principal (lecture seule, agrège l'existant).
async function getQhseKpi() {
  const tiles = await one(
    `SELECT
      (SELECT COUNT(*) FROM qhse_analyses WHERE created_at >= date_trunc('month', CURRENT_DATE))::int AS analyses_mois,
      (SELECT COUNT(*) FILTER (WHERE conformite = 'conforme') FROM qhse_analyses WHERE created_at >= date_trunc('month', CURRENT_DATE))::int AS analyses_conformes,
      (SELECT COUNT(*) FILTER (WHERE conformite = 'non_conforme') FROM qhse_analyses WHERE created_at >= date_trunc('month', CURRENT_DATE))::int AS analyses_nc,
      (SELECT COUNT(*) FROM qhse_nonconformities WHERE statut <> 'cloturee')::int AS nc_ouvertes,
      (SELECT COUNT(*) FROM stock_lots WHERE statut_qualite = 'bloque')::int AS lots_bloques,
      (SELECT COUNT(*) FROM qhse_complaints WHERE statut <> 'cloturee')::int AS reclamations_ouvertes,
      (SELECT COUNT(*) FROM qhse_supplier_complaints WHERE statut <> 'cloturee')::int AS reclamations_fourn_ouvertes,
      (SELECT COUNT(*) FROM qhse_actions WHERE statut IN ('a_faire', 'en_cours') AND echeance IS NOT NULL AND echeance < CURRENT_DATE)::int AS actions_retard`);
  const lotsParStatut = await all(
    `SELECT COALESCE(statut_qualite, 'en_attente') AS label, COUNT(*)::int AS count
       FROM stock_lots GROUP BY COALESCE(statut_qualite, 'en_attente') ORDER BY count DESC`);
  const ncParGravite = await all(
    `SELECT COALESCE(sev.libelle, '—') AS label, COUNT(*)::int AS count
       FROM qhse_nonconformities nc LEFT JOIN qhse_nc_severities sev ON sev.id = nc.severity_id
      WHERE nc.statut <> 'cloturee' GROUP BY sev.libelle ORDER BY count DESC`);
  const ncOuvertesListe = await all(
    `SELECT numero, description, statut, created_at FROM qhse_nonconformities
      WHERE statut <> 'cloturee' ORDER BY created_at DESC LIMIT 8`);
  const actionsRetardListe = await all(
    `SELECT numero, description, responsable, echeance FROM qhse_actions
      WHERE statut IN ('a_faire', 'en_cours') AND echeance IS NOT NULL AND echeance < CURRENT_DATE
      ORDER BY echeance ASC LIMIT 8`);
  return { ...tiles, lotsParStatut, ncParGravite, ncOuvertesListe, actionsRetardListe };
}

module.exports = { getAchatsKpi, getRhKpi, getStockKpi, getQhseKpi };
