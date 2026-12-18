// =============================================================================
// Moteur de calcul des champs dérivés du rapport hebdomadaire BU.
// Reproduit les formules des cellules « blanches » (calculées) du classeur Excel.
//
// Deux contextes :
//   - Section FIXE (liste d'indicateurs) : chaque ligne porte {valeur, objectif, ...}.
//     Certaines lignes ont une valeur CALCULÉE à partir des autres lignes de la section
//     (line.kind === 'calc', line.calc = nom de formule). Puis écart/% vs objectif par ligne.
//   - Section RÉPÉTABLE : chaque colonne calc (col.kind === 'calc', col.calc) est calculée
//     à partir des autres colonnes de la même ligne (+ jours travaillés).
// =============================================================================

const n = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
// Division sûre : null si diviseur nul/absent.
const div = (a, b) => {
  const x = n(a), y = n(b);
  if (x === null || y === null || y === 0) return null;
  return x / y;
};
const sub = (a, b) => {
  const x = n(a), y = n(b);
  if (x === null && y === null) return null;
  return (x || 0) - (y || 0);
};
const round = (v, d = 2) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

// Saisie journalière : clés jN (j0 = lundi … j5 = samedi, j6 = dimanche si la BU travaille le
// dimanche). Total = somme des jours renseignés (null si aucun, pour afficher « — » plutôt que 0).
const DAY_KEYS = ['j0', 'j1', 'j2', 'j3', 'j4', 'j5', 'j6'];
const sumDays = (d, key) => {
  let any = false, s = 0;
  for (const dk of DAY_KEYS) { const v = n(d[`${key}_${dk}`]); if (v !== null) { any = true; s += v; } }
  return any ? round(s) : null;
};

// --- Formules des VALEURS calculées d'une section fixe (map line_key -> valeur) ----
const FIXED_FORMULAS = {
  conso_horaire:      (m) => round(div(m.gasoil_groupes, m.heures_groupes)),
  gasoil_total:       (m) => round((n(m.gasoil_groupes) || 0) + (n(m.gasoil_vehicules) || 0)),
  cout_gasoil:        (m) => round(((n(m.gasoil_groupes) || 0) + (n(m.gasoil_vehicules) || 0)) * (n(m.prix_litre) || 0)),
  caisse_fin:         (m) => round((n(m.caisse_lundi) || 0) + (n(m.encaissements) || 0) - (n(m.decaissements) || 0)),
  treso_dispo:        (m) => round((n(m.caisse_lundi) || 0) + (n(m.encaissements) || 0) - (n(m.decaissements) || 0) + (n(m.soldes_bancaires) || 0)),
  besoin_financement: (m) => {
    const treso = (n(m.caisse_lundi) || 0) + (n(m.encaissements) || 0) - (n(m.decaissements) || 0) + (n(m.soldes_bancaires) || 0);
    return round((n(m.paiements_fourn_s1) || 0) + (n(m.autres_decaiss_s1) || 0) - treso);
  },
  disponibilite:      (m) => round(mul100(div(sub(m.temps_ouverture, m.arret_pannes), m.temps_ouverture))),
  taux_maintenance:   (m) => round(mul100(div(m.prev_realisees, m.prev_planifiees))),
  absenteisme:        (m) => round(mul100(div(sub(m.effectif_inscrit, m.effectif_present), m.effectif_inscrit))),
  marge_brute:        (m) => round((n(m.ca_facture) || 0) - (n(m.cout_achat) || 0)),
};

const mul100 = (v) => (v === null ? null : v * 100);

// --- Formules des COLONNES calculées d'une section répétable (row data `d`, jours `j`) ----
const ROW_FORMULAS = {
  // Production
  pct:          (d) => round(mul100(div(d.total, d.objectif))),
  absorption:   (d, j) => round(mul100(div(d.total, mulN(d.capacite_jour, j)))),
  taux_nc:      (d) => round(mul100(div(d.non_conformes, d.total))),
  // Consommations
  ecart_conso:  (d) => round(sub(d.reel, d.theorique)),
  taux_perte:   (d) => round(mul100(div(sub(d.reel, d.theorique), d.theorique))),
  alerte_perte: (d) => {
    const tp = mul100(div(sub(d.reel, d.theorique), d.theorique));
    const seuil = n(d.seuil_tolere);
    if (tp === null || seuil === null) return '';
    return tp > seuil ? '⚠' : '';
  },
  // Stocks (production)
  stock_fin:    (d) => round((n(d.debut) || 0) + (n(d.entrees) || 0) - (n(d.sorties) || 0)),
  sorties_moy:  (d, j) => round(div(d.sorties, j)),
  couverture:   (d, j) => round(div((n(d.debut) || 0) + (n(d.entrees) || 0) - (n(d.sorties) || 0), div(d.sorties, j)), 1),
  alerte_stock: (d) => {
    const fin = (n(d.debut) || 0) + (n(d.entrees) || 0) - (n(d.sorties) || 0);
    const min = n(d.stock_min);
    if (min === null) return '';
    return fin < min ? '⚠' : '';
  },
  // Stocks / rotation (négoce)
  stock_fin_negoce:  (d) => round((n(d.debut) || 0) + (n(d.arrivages) || 0) - (n(d.ventes) || 0)),
  ventes_moy:        (d, j) => round(div(d.ventes, j)),
  couverture_negoce: (d, j) => round(div((n(d.debut) || 0) + (n(d.arrivages) || 0) - (n(d.ventes) || 0), div(d.ventes, j)), 1),
  pct_ca:            (d) => round(mul100(div(d.ca_semaine, d.objectif_ca))),
  // Immobilier
  reste_mois:        (d) => round(sub(d.facture_mois, d.encaisse_mois)),
};

const mulN = (a, b) => {
  const x = n(a), y = n(b);
  if (x === null || y === null) return null;
  return x * y;
};

// Applique les calculs à UNE section (fixe ou répétable) et renvoie les lignes enrichies.
// `section` = définition du gabarit ; `lines` = [{ line_key, data, ... }].
function computeSection(section, lines, jours = 6) {
  if (!section) return lines;
  if (section.type === 'fixed') {
    // 1) map des valeurs saisies
    const m = {};
    for (const l of lines) m[l.line_key] = n(l.data?.valeur);
    // 2) valeurs calculées (lignes kind:'calc')
    const byKey = Object.fromEntries((section.lines || []).map((def) => [def.line_key, def]));
    for (const l of lines) {
      const def = byKey[l.line_key];
      if (def && def.kind === 'calc' && FIXED_FORMULAS[def.calc]) {
        const v = FIXED_FORMULAS[def.calc](m);
        l.data = { ...l.data, valeur: v };
        m[l.line_key] = v;
      }
    }
    // 3) écart / % vs objectif, par ligne
    for (const l of lines) {
      const valeur = n(l.data?.valeur);
      const objectif = n(l.data?.objectif);
      const ecart = objectif === null ? null : (valeur === null ? null : round(valeur - objectif));
      const pct = round(mul100(div(valeur, objectif)));
      l.data = { ...l.data, ecart, pct };
    }
    return lines;
  }
  // Section répétable : colonnes journalières (somme) puis colonnes calc par ligne
  const dailyCols = (section.columns || []).filter((c) => c.daily);
  const calcCols = (section.columns || []).filter((c) => c.kind === 'calc' && c.calc);
  for (const l of lines) {
    const d = { ...(l.data || {}) };
    for (const c of dailyCols) {
      const s = sumDays(d, c.key); // Total = Σ des jours saisis
      // Repli de compatibilité : si aucun jour n'est renseigné mais qu'un total hérité existe
      // (rapports créés avant la saisie journalière), on le conserve.
      d[c.key] = (s === null && d[c.key] !== null && d[c.key] !== undefined && d[c.key] !== '') ? n(d[c.key]) : s;
    }
    for (const c of calcCols) {
      if (ROW_FORMULAS[c.calc]) d[c.key] = ROW_FORMULAS[c.calc](d, jours);
    }
    l.data = d;
  }
  return lines;
}

module.exports = { computeSection };
