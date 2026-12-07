const express = require('express');
const { all, one, withTransaction } = require('../../../db');
const { requireAuth } = require('../../../middleware/auth');
const { requireSubModule, requireSubModuleWrite, isSuperAdmin, visibleBusinessUnitIds } = require('../../../middleware/permissions');
const { logAction } = require('../../audit/audit.service');
const { nextRef } = require('../../dsi/dsi.numbering');
const workflow = require('./commande.workflow');
const commandePdf = require('./commande.pdf');

// Bons de commande commerciaux — saisie unifiée multi-BU. Chaque Business Unit porte sa propre
// unité de commande (business_units.unite_commande) : un bon peut mélanger des produits de
// plusieurs BU, chacun dans l'unité de sa BU (casier / carton / …). Recalcul des montants et gel
// des prix CÔTÉ SERVEUR : le client ne fixe jamais un prix. Workflow (validations, contrôle stock
// en éventail par BU, PDF) inchangé. Les anciens bons « yaourt » / « divers » restent lisibles.
const router = express.Router();
router.use(requireAuth, requireSubModule('commerce.commandes'));
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite('commerce.commandes');

const err400 = (msg) => { const e = new Error(msg); e.status = 400; return e; };

// Entité de rattachement des bons commerciaux : l'entité commerciale du groupe (CCG).
// Sert au contrôle de gestion restreint par entité (voir commande.workflow.canActOnStep).
async function defaultEntityId() {
  const row = await one(`SELECT id FROM entities WHERE code = 'CCG'`);
  return row ? row.id : null;
}

async function getSetting(cle, def) {
  const row = await one(`SELECT valeur FROM commerce_settings WHERE cle = $1 AND business_unit_id IS NULL`, [cle]);
  return row ? row.valeur : def;
}

// Recalcule les lignes (prix figés depuis les tarifs ACTIFS) + les totaux. Lecture seule, déterministe.
// L'unité de chaque ligne est celle de la BU du produit (business_units.unite_commande) : un bon
// peut donc mélanger casiers (ex. Yaourt) et cartons (ex. Lait/Tomate) dans la même commande.
async function computeLines(beneficiaireType, inputLines) {
  const categorie = beneficiaireType === 'grossiste' ? 'grossiste' : 'commercial';
  const seen = new Set();
  const lines = [];
  let montant = 0, casiers = 0, cartons = 0;
  for (const l of (inputLines || [])) {
    const pid = Number(l.product_id);
    const qte = Number(l.quantite);
    if (!pid || qte === 0 || l.quantite === '' || l.quantite == null) continue; // qté 0/vide → pas de ligne
    if (!Number.isInteger(qte)) throw err400('Quantité invalide : nombre entier requis.');
    if (qte < 0) throw err400('Quantité négative interdite.');
    if (seen.has(pid)) throw err400('Produit en double dans la commande.');
    seen.add(pid);
    const prod = await one(
      `SELECT p.id, p.designation, p.business_unit_id, bu.unite_commande
         FROM products p LEFT JOIN business_units bu ON bu.id = p.business_unit_id
        WHERE p.id = $1 AND p.type_article = 'produit_fini'`, [pid]);
    if (!prod) throw err400(`Produit ${pid} introuvable ou non « produit fini ».`);
    const unite = prod.unite_commande;
    if (!unite) throw err400(`La Business Unit de « ${prod.designation} » n'a pas d'unité de commande : produit non commandable.`);
    // Tarif OPTIONNEL : sans tarif actif, le produit reste commandable au prix 0 (à compléter plus
    // tard dans Commerce → Tarifs). La quantité compte quand même dans le remplissage du véhicule.
    const tarif = await one(`SELECT id, prix FROM commande_tarifs WHERE product_id = $1 AND categorie_tarif = $2 AND actif`, [pid, categorie]);
    const prix = tarif ? Number(tarif.prix) : 0;
    const montantLigne = Math.round(prix * qte * 10000) / 10000;
    montant += montantLigne;
    if (unite === 'casier') casiers += qte; else if (unite === 'carton') cartons += qte;
    lines.push({
      product_id: pid, libelle_fige: prod.designation, business_unit_id: prod.business_unit_id,
      unite, quantite: qte, categorie_tarif: categorie,
      prix_unitaire_fige: prix, montant_ligne: montantLigne, tarif_source_id: tarif ? tarif.id : null,
    });
  }
  return { categorie, lines, montant_total: montant, total_casiers: casiers, total_cartons: cartons,
    totals: { casier: casiers, carton: cartons } };
}

// Capacité + taux de remplissage du véhicule, par unité. Un bon multi-unités est évalué sur CHAQUE
// dimension présente : la jauge (capacite_figee / taux_remplissage) reflète la dimension la plus
// remplie, et `over` vaut true dès qu'une dimension dépasse la capacité du véhicule.
async function fillRate(vehicleId, totals) {
  if (!vehicleId) return { capacite: null, taux: null, over: false };
  const v = await one(`SELECT capacite_casiers, capacite_cartons FROM vehicles WHERE id = $1`, [Number(vehicleId)]);
  if (!v) return { capacite: null, taux: null, over: false };
  const dims = [
    { qty: totals.casier || 0, cap: v.capacite_casiers },
    { qty: totals.carton || 0, cap: v.capacite_cartons },
  ].filter(d => d.qty > 0 && d.cap && d.cap > 0);
  let taux = null, capacite = null, over = false;
  for (const d of dims) {
    const tx = Math.round((d.qty / d.cap) * 10000) / 100;
    if (taux == null || tx > taux) { taux = tx; capacite = d.cap; }
    if (tx > 100) over = true;
  }
  return { capacite, taux, over };
}

const DETAIL_SELECT = `
  SELECT c.*,
         co.code AS commercial_code, TRIM(CONCAT(COALESCE(ce.prenom, co.prenom), ' ', COALESCE(ce.nom, co.nom))) AS commercial_nom,
         g.code AS grossiste_code, g.raison_sociale AS grossiste_nom,
         bu.nom AS business_unit_nom,
         v.immatriculation AS vehicle_immatriculation, v.marque AS vehicle_marque,
         v.capacite_casiers AS vehicle_capacite_casiers, v.capacite_cartons AS vehicle_capacite_cartons,
         TRIM(CONCAT(u.prenom, ' ', u.nom)) AS created_by_nom
    FROM commandes_commerciales c
    LEFT JOIN commerciaux co   ON co.id = c.commercial_id
    LEFT JOIN employees ce     ON ce.id = co.employee_id
    LEFT JOIN grossistes g     ON g.id = c.grossiste_id
    LEFT JOIN business_units bu ON bu.id = c.business_unit_id
    LEFT JOIN vehicles v       ON v.id = c.vehicle_id
    LEFT JOIN users u          ON u.id = c.created_by`;

// Liste. Par défaut « mes commandes » ; filtres statut / type / mine.
router.get('/', async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.query.mine === '1') { params.push(req.user.id); where.push(`c.created_by = $${params.length}`); }
    // File « Mes validations » : bons en cours dont l'étape courante requiert un rôle que je détiens.
    if (req.query.a_valider === '1') {
      where.push(`c.statut = 'en_validation'`);
      if (!isSuperAdmin(req.user)) {
        const roles = [...new Set((req.user.roles || []).map(r => r.role_code))];
        if (roles.length === 0) return res.json([]);
        params.push(roles);
        where.push(`EXISTS (SELECT 1 FROM workflow_steps ws WHERE ws.id = c.current_step_id AND ws.role_code_requis = ANY($${params.length}))`);
      }
    }
    if (req.query.statut) { params.push(req.query.statut); where.push(`c.statut = $${params.length}`); }
    if (req.query.type) { params.push(req.query.type); where.push(`c.type_formulaire = $${params.length}`); }
    // Visibilité par BU (vue « Toutes ») : un utilisateur restreint à des BU ne voit que les bons
    // qu'il a créés, rattachés à ses BU, ou comportant une ligne de ses BU. « Mes commandes » et
    // « Mes validations » ont déjà leur propre filtrage. Sans restriction de BU => voit tout.
    const visible = visibleBusinessUnitIds(req.user);
    if (visible && req.query.mine !== '1' && req.query.a_valider !== '1') {
      params.push(req.user.id); const pUser = params.length;
      params.push(visible); const pBu = params.length;
      where.push(`(c.created_by = $${pUser} OR c.business_unit_id = ANY($${pBu})
                   OR EXISTS (SELECT 1 FROM commande_lignes l WHERE l.commande_id = c.id AND l.business_unit_id = ANY($${pBu})))`);
    }
    const sql = DETAIL_SELECT + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY c.created_at DESC';
    res.json(await all(sql, params));
  } catch (e) { next(e); }
});

// Catalogue unifié : tous les produits finis des BU commandables (unite_commande non nul), groupés
// par BU côté client, chacun portant l'unité de sa BU + ses deux tarifs (commercial / grossiste).
router.get('/catalogue', async (req, res, next) => {
  try {
    const products = await all(`
      SELECT p.id AS product_id, p.code, p.designation, p.business_unit_id,
             bu.nom AS business_unit_nom, bu.unite_commande AS unite,
             tc.prix AS prix_commercial, tg.prix AS prix_grossiste
        FROM products p
        JOIN business_units bu ON bu.id = p.business_unit_id AND bu.unite_commande IS NOT NULL
        LEFT JOIN commande_tarifs tc ON tc.product_id = p.id AND tc.categorie_tarif = 'commercial' AND tc.actif
        LEFT JOIN commande_tarifs tg ON tg.product_id = p.id AND tg.categorie_tarif = 'grossiste'  AND tg.actif
       WHERE p.type_article = 'produit_fini' AND p.actif
       ORDER BY bu.nom NULLS LAST, p.designation`);
    res.json({ products });
  } catch (e) { next(e); }
});

// Circuit de validation configuré + titulaires de chaque rôle (visibilité « config approbateurs »).
// Signale une étape sans titulaire actif (qui bloquerait l'avancement du bon).
router.get('/circuit', async (req, res, next) => {
  try {
    const tpl = await one(`SELECT id FROM workflow_templates WHERE module_code = 'bon_commande_commercial' AND actif`);
    if (!tpl) return res.json({ steps: [] });
    const steps = await all(`SELECT ordre, code, nom, role_code_requis FROM workflow_steps WHERE workflow_template_id = $1 ORDER BY ordre`, [tpl.id]);
    for (const s of steps) {
      s.holders = s.role_code_requis
        ? (await all(`SELECT DISTINCT TRIM(CONCAT(u.prenom,' ',u.nom)) AS nom
                        FROM users u JOIN user_entity_roles uer ON uer.user_id = u.id
                       WHERE u.actif = true AND uer.role_code = $1 ORDER BY 1`, [s.role_code_requis])).map(r => r.nom)
        : [];
    }
    res.json({ steps });
  } catch (e) { next(e); }
});

// Tableau de bord : agrégats (filtres période / type / BU).
router.get('/stats', async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.query.from) { params.push(req.query.from); where.push(`c.created_at >= $${params.length}`); }
    if (req.query.to) { params.push(req.query.to); where.push(`c.created_at <= ($${params.length}::date + 1)`); }
    if (req.query.type) { params.push(req.query.type); where.push(`c.type_formulaire = $${params.length}`); }
    if (req.query.business_unit_id) { params.push(Number(req.query.business_unit_id)); where.push(`c.business_unit_id = $${params.length}`); }
    const W = where.length ? ' WHERE ' + where.join(' AND ') : '';

    const totaux = await one(`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE statut='brouillon')::int     AS brouillon,
             COUNT(*) FILTER (WHERE statut='en_validation')::int AS en_validation,
             COUNT(*) FILTER (WHERE statut='valide')::int        AS valide,
             COUNT(*) FILTER (WHERE statut='rejetee')::int       AS rejetee,
             COUNT(*) FILTER (WHERE statut='annulee')::int       AS annulee,
             COALESCE(SUM(montant_total) FILTER (WHERE statut NOT IN ('annulee','rejetee')),0) AS montant_total,
             COALESCE(SUM(total_casiers),0)::int AS casiers,
             COALESCE(SUM(total_cartons),0)::int AS cartons,
             AVG(EXTRACT(EPOCH FROM (updated_at - submitted_at))/86400.0)
               FILTER (WHERE statut='valide' AND submitted_at IS NOT NULL) AS delai_moyen_jours
        FROM commandes_commerciales c ${W}`, params);

    const parType = await all(`
      SELECT c.type_formulaire AS type, COUNT(*)::int AS count,
             COALESCE(SUM(c.montant_total) FILTER (WHERE statut NOT IN ('annulee','rejetee')),0) AS montant
        FROM commandes_commerciales c ${W} GROUP BY c.type_formulaire ORDER BY c.type_formulaire`, params);

    const parEtape = await all(`
      SELECT ws.code, ws.nom, COUNT(*)::int AS count
        FROM commandes_commerciales c JOIN workflow_steps ws ON ws.id = c.current_step_id
       ${W ? W + ' AND' : ' WHERE'} c.statut='en_validation'
       GROUP BY ws.code, ws.nom, ws.ordre ORDER BY ws.ordre`, params);

    const parBu = await all(`
      SELECT bu.nom AS business_unit_nom, COUNT(*)::int AS count,
             COALESCE(SUM(c.montant_total) FILTER (WHERE statut NOT IN ('annulee','rejetee')),0) AS montant
        FROM commandes_commerciales c LEFT JOIN business_units bu ON bu.id = c.business_unit_id
       ${W} GROUP BY bu.nom ORDER BY count DESC`, params);

    res.json({ totaux, parType, parEtape, parBu });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const row = await one(DETAIL_SELECT + ' WHERE c.id = $1', [Number(req.params.id)]);
    if (!row) return res.status(404).json({ error: 'Commande introuvable.' });
    row.lignes = await all(
      `SELECT l.*, bu.nom AS business_unit_nom FROM commande_lignes l
         LEFT JOIN business_units bu ON bu.id = l.business_unit_id
        WHERE l.commande_id = $1 ORDER BY l.id`, [row.id]);
    res.json(row);
  } catch (e) { next(e); }
});

// Type de formulaire conservé pour les anciens bons ; les nouveaux bons unifiés sont « standard ».
function normType(t) { return ['yaourt', 'divers', 'standard'].includes(t) ? t : 'standard'; }

function validateHeader(b) {
  if (!['commercial', 'grossiste'].includes(b.beneficiaire_type)) throw err400('Type de bénéficiaire invalide.');
  if (b.beneficiaire_type === 'commercial' && !b.commercial_id) throw err400('Commercial bénéficiaire obligatoire.');
  if (b.beneficiaire_type === 'grossiste' && !b.grossiste_id) throw err400('Grossiste bénéficiaire obligatoire.');
}

async function writeLines(tx, commandeId, lines) {
  await tx.run('DELETE FROM commande_lignes WHERE commande_id = $1', [commandeId]);
  for (const l of lines) {
    await tx.run(
      `INSERT INTO commande_lignes
         (commande_id, product_id, libelle_fige, business_unit_id, unite, quantite, categorie_tarif, prix_unitaire_fige, montant_ligne, tarif_source_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [commandeId, l.product_id, l.libelle_fige, l.business_unit_id, l.unite, l.quantite, l.categorie_tarif, l.prix_unitaire_fige, l.montant_ligne, l.tarif_source_id]);
  }
}

// Création d'un brouillon.
router.post('/', requireCreate, async (req, res, next) => {
  try {
    const b = req.body || {};
    validateHeader(b);
    const typeF = normType(b.type_formulaire);
    const computed = await computeLines(b.beneficiaire_type, b.lines);
    const { capacite, taux } = await fillRate(b.vehicle_id, computed.totals);
    const entityId = await defaultEntityId();
    const id = await withTransaction(async (tx) => {
      // Numéro de série attribué dès la CRÉATION : chaque bon (brouillon compris) porte son n°.
      const numero = await nextRef(tx, { scope: 'bon_commande_commercial', prefix: 'BC-COM', pad: 4 });
      const row = await tx.one(
        `INSERT INTO commandes_commerciales
           (type_formulaire, beneficiaire_type, commercial_id, grossiste_id, entity_id, business_unit_id,
            vehicle_id, capacite_figee, statut, montant_total, total_casiers, total_cartons, taux_remplissage, created_by, numero)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'brouillon',$9,$10,$11,$12,$13,$14) RETURNING id`,
        [typeF, b.beneficiaire_type,
         b.beneficiaire_type === 'commercial' ? Number(b.commercial_id) : null,
         b.beneficiaire_type === 'grossiste' ? Number(b.grossiste_id) : null,
         entityId, b.business_unit_id || null, b.vehicle_id || null, capacite,
         computed.montant_total, computed.total_casiers, computed.total_cartons, taux, req.user.id, numero]);
      await writeLines(tx, row.id, computed.lines);
      return row.id;
    });
    await logAction({ tableName: 'commandes_commerciales', recordId: id, action: 'creation', userId: req.user.id, details: { type: typeF } });
    res.status(201).json(await one(DETAIL_SELECT + ' WHERE c.id = $1', [id]));
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    next(e);
  }
});

// Mise à jour d'un brouillon (uniquement en brouillon : un bon soumis est figé).
router.put('/:id', requireEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await one('SELECT * FROM commandes_commerciales WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Commande introuvable.' });
    if (existing.statut !== 'brouillon') return res.status(409).json({ error: 'Seul un brouillon peut être modifié.' });
    const b = { ...existing, ...req.body };
    validateHeader(b);
    const typeF = normType(b.type_formulaire);
    const computed = await computeLines(b.beneficiaire_type, req.body.lines);
    const vehicleId = 'vehicle_id' in req.body ? req.body.vehicle_id : existing.vehicle_id;
    const { capacite, taux } = await fillRate(vehicleId, computed.totals);
    await withTransaction(async (tx) => {
      await tx.run(
        `UPDATE commandes_commerciales SET
           type_formulaire=$1, beneficiaire_type=$2, commercial_id=$3, grossiste_id=$4,
           business_unit_id=$5, vehicle_id=$6, capacite_figee=$7,
           montant_total=$8, total_casiers=$9, total_cartons=$10, taux_remplissage=$11,
           updated_at=now() WHERE id=$12`,
        [typeF, b.beneficiaire_type,
         b.beneficiaire_type === 'commercial' ? Number(b.commercial_id) : null,
         b.beneficiaire_type === 'grossiste' ? Number(b.grossiste_id) : null,
         b.business_unit_id || null, vehicleId || null, capacite,
         computed.montant_total, computed.total_casiers, computed.total_cartons, taux, id]);
      await writeLines(tx, id, computed.lines);
    });
    await logAction({ tableName: 'commandes_commerciales', recordId: id, action: 'modification', userId: req.user.id, details: {} });
    res.json(await one(DETAIL_SELECT + ' WHERE c.id = $1', [id]));
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    next(e);
  }
});

// Soumission : contrôles (au moins une qté positive, dépassement bloqué, motif si sous-charge),
// attribution du numéro, entrée dans le circuit de validation à la 1re étape.
router.post('/:id/submit', requireEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const c = await one('SELECT * FROM commandes_commerciales WHERE id = $1', [id]);
    if (!c) return res.status(404).json({ error: 'Commande introuvable.' });
    if (c.statut !== 'brouillon') return res.status(409).json({ error: 'Commande déjà soumise.' });

    // Re-fige les prix depuis les lignes stockées (prix du moment de la soumission).
    const stored = await all('SELECT product_id, quantite FROM commande_lignes WHERE commande_id = $1', [id]);
    const computed = await computeLines(c.beneficiaire_type, stored);
    if (computed.lines.length === 0) return res.status(400).json({ error: 'Au moins une quantité positive est requise.' });

    const { capacite, taux, over } = await fillRate(c.vehicle_id, computed.totals);
    if (over) {
      return res.status(400).json({ error: `Charge supérieure à la capacité du véhicule. Réduisez les quantités ou changez de véhicule.` });
    }
    const seuil = Number(await getSetting('bc_remplissage_seuil', '100'));
    const motif = (req.body && req.body.motif_sous_charge) || null;
    if (taux != null && taux < seuil && !motif) {
      return res.status(400).json({ error: `Remplissage ${taux}% < seuil ${seuil}%. Un motif de sous-charge est obligatoire.`, code: 'motif_requis', taux, seuil });
    }

    const tpl = await one(`SELECT id FROM workflow_templates WHERE module_code = 'bon_commande_commercial' AND actif`);
    const step1 = tpl ? await one(`SELECT id, code, nom, role_code_requis FROM workflow_steps WHERE workflow_template_id = $1 ORDER BY ordre LIMIT 1`, [tpl.id]) : null;

    const entId = c.entity_id || await defaultEntityId();
    const numero = await withTransaction(async (tx) => {
      // Le n° est désormais posé à la création ; on le garde (repli nextRef pour d'anciens brouillons sans n°).
      const num = c.numero || await nextRef(tx, { scope: 'bon_commande_commercial', prefix: 'BC-COM', pad: 4 });
      await tx.run(
        `UPDATE commandes_commerciales SET
           numero=$1, statut='en_validation', workflow_template_id=$2, current_step_id=$3,
           capacite_figee=$4, taux_remplissage=$5, motif_sous_charge=$6, entity_id=COALESCE(entity_id,$7),
           submitted_at=now(), updated_at=now()
         WHERE id=$8`,
        [num, tpl ? tpl.id : null, step1 ? step1.id : null, capacite, taux, motif, entId, id]);
      // Ouvre la 1re étape du circuit (ligne de validation « en attente ») dans la même transaction.
      if (step1 && step1.role_code_requis) {
        await workflow.openFirstStep(tx, { ...c, numero: num, montant_total: computed.montant_total }, step1, computed.lines, req.user.id);
      }
      return num;
    });
    await logAction({ tableName: 'commandes_commerciales', recordId: id, action: 'soumission', userId: req.user.id, details: { numero } });
    if (step1 && step1.role_code_requis) {
      try { await workflow.notifyRole(step1.role_code_requis, 'Bon de commande', `Nouveau bon ${numero} à valider (${step1.nom}).`, `/commerce/commandes/${id}`); } catch (e) { /* non bloquant */ }
    }
    res.json(await one(DETAIL_SELECT + ' WHERE c.id = $1', [id]));
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    next(e);
  }
});

// Suppression d'un brouillon.
router.delete('/:id', requireEdit, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const c = await one('SELECT statut FROM commandes_commerciales WHERE id = $1', [id]);
    if (!c) return res.status(404).json({ error: 'Commande introuvable.' });
    if (c.statut !== 'brouillon') return res.status(409).json({ error: 'Seul un brouillon peut être supprimé.' });
    await withTransaction(async (tx) => { await tx.run('DELETE FROM commandes_commerciales WHERE id = $1', [id]); });
    await logAction({ tableName: 'commandes_commerciales', recordId: id, action: 'suppression', userId: req.user.id, details: {} });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Téléchargement du bon de commande PDF (généré à la validation complète ; régénéré si absent).
router.get('/:id/pdf', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const c = await one('SELECT numero, statut FROM commandes_commerciales WHERE id = $1', [id]);
    if (!c) return res.status(404).json({ error: 'Commande introuvable.' });
    let doc = await commandePdf.getStored(id);
    if (!doc || !doc.contenu) {
      if (c.statut !== 'valide') return res.status(409).json({ error: 'Le bon de commande PDF est disponible après validation complète.' });
      await commandePdf.generateAndStore(id, req.user.id);
      doc = await commandePdf.getStored(id);
    }
    if (!doc || !doc.contenu) return res.status(404).json({ error: 'Document indisponible.' });
    res.setHeader('Content-Type', doc.mime || 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${(c.numero || 'BC_' + id).replace(/\s+/g, '_')}.pdf"`);
    res.send(doc.contenu);
  } catch (e) { next(e); }
});

// ── Workflow ────────────────────────────────────────────────────────────────
router.get('/:id/workflow', async (req, res, next) => {
  try {
    const wf = await workflow.getWorkflow(Number(req.params.id));
    if (!wf) return res.status(404).json({ error: 'Commande introuvable.' });
    res.json(wf);
  } catch (e) { next(e); }
});

const action = (fn) => async (req, res, next) => {
  try {
    const out = await fn(Number(req.params.id), req.user, req.body || {});
    res.json({ ok: true, ...out });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};

router.post('/:id/validate', action(workflow.validateStep));
router.post('/:id/stock-confirm', action(workflow.confirmStock));
router.post('/:id/return', action(workflow.returnStep));
router.post('/:id/cancel', action(workflow.cancelOrder));

module.exports = router;
