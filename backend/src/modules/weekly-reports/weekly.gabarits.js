// =============================================================================
// Catalogue des GABARITS de rapport hebdomadaire BU (digitalisation du classeur
// Excel « Rapport hebdomadaire des BU - Groupe CCG »).
//
// Les gabarits sont définis EN CODE (et non en base) pour pouvoir ajouter/ajuster
// des indicateurs facilement — mêmes principes que les modèles d'évaluation RH et
// les plans de contrôle QHSE. Les VALEURS saisies/pré-remplies sont stockées en base
// (weekly_reports + weekly_report_lines), repérées par (section_key, line_key).
//
// Vocabulaire :
//   - section.type = 'fixed'  → liste d'indicateurs figée (lignes seedées du gabarit) ;
//     colonnes standard : valeur (saisie) · objectif · écart · %réalisation · commentaire.
//   - section.type = 'repeat' → lignes libres ajoutées par la BU (produits, articles,
//     lots, approvisionnements, alertes…) ; colonnes propres à la section.
//   - col.kind = 'input' (saisi BU, « jaune » du classeur) · 'calc' (calculé, « blanc »)
//     · 'const' (préréférence, ex. objectif budgété) · 'label' (texte libre d'une ligne repeat).
//   - col.calc = clé de la formule appliquée côté service (weekly.compute.js).
//   - col.source = origine du pré-remplissage automatique ('production' | 'stock' |
//     'ventes' | 'carburant'), exploitée au Lot 5.
//
// Montants en GNF. Semaine = lundi → samedi (jours_travailles, défaut 6).
// =============================================================================

// ---- Colonnes standard d'une section « liste d'indicateurs » (fixed) --------
// Reproduit les colonnes I..M du classeur : Total/fin de semaine · Objectif · Écart ·
// % réalisation · Commentaire.
const INDIC_COLS = [
  { key: 'valeur',      label: 'Total / fin de semaine', kind: 'input' },
  { key: 'objectif',    label: 'Objectif de la semaine', kind: 'const' },
  { key: 'ecart',       label: 'Écart / objectif',       kind: 'calc', calc: 'ecart' },
  { key: 'pct',         label: '% de réalisation',       kind: 'calc', calc: 'pct', unit: '%' },
  { key: 'commentaire', label: 'Commentaire / action',   kind: 'input' },
];

const indic = (line_key, libelle, unite, extra = {}) =>
  ({ line_key, libelle, unite, ...extra });

// ---- Sections communes à tous les gabarits ---------------------------------
// 4/5. CARBURANT ET ÉNERGIE (identique Production / Négoce / Immobilier)
const SECTION_CARBURANT = {
  key: 'carburant',
  titre: 'Carburant et énergie',
  type: 'fixed',
  columns: INDIC_COLS,
  lines: [
    indic('gasoil_groupes',   'Gasoil groupes électrogènes', 'litres', { source: 'carburant' }),
    indic('heures_groupes',   'Heures de marche des groupes', 'heures'),
    indic('conso_horaire',    'Consommation horaire des groupes', 'L / h', { kind: 'calc', calc: 'conso_horaire' }),
    indic('gasoil_vehicules', 'Gasoil véhicules et engins (chariots, camions)', 'litres', { source: 'carburant' }),
    indic('gasoil_total',     'Total gasoil consommé', 'litres', { kind: 'calc', calc: 'gasoil_total' }),
    indic('prix_litre',       'Prix moyen du litre de gasoil', 'GNF / L'),
    indic('cout_gasoil',      'Coût du gasoil', 'GNF', { kind: 'calc', calc: 'cout_gasoil' }),
    indic('coupures_edg',     'Coupures du réseau EDG', 'heures'),
    indic('elec_edg',         'Électricité EDG consommée', 'kWh'),
    indic('gasoil_cuve',      'Gasoil en cuve (fin de journée)', 'litres'),
  ],
};

// 6. TRÉSORERIE DE LA SEMAINE (identique partout)
const SECTION_TRESORERIE = {
  key: 'tresorerie',
  titre: 'Trésorerie de la semaine',
  type: 'fixed',
  note: 'Trésorerie disponible = caisse + banques en fin de semaine. Besoin de financement = paiements de la semaine suivante − trésorerie disponible.',
  columns: INDIC_COLS,
  lines: [
    indic('caisse_lundi',       'Solde de caisse au lundi matin', 'GNF'),
    indic('encaissements',      'Encaissements', 'GNF'),
    indic('decaissements',      'Décaissements', 'GNF'),
    indic('caisse_fin',         'Solde de caisse en fin de semaine', 'GNF', { kind: 'calc', calc: 'caisse_fin' }),
    indic('soldes_bancaires',   'Soldes bancaires (fin de journée)', 'GNF'),
    indic('treso_dispo',        'Trésorerie disponible en fin de semaine', 'GNF', { kind: 'calc', calc: 'treso_dispo' }),
    indic('paiements_fourn_s1', 'Paiements fournisseurs à échéance la semaine suivante', 'GNF'),
    indic('autres_decaiss_s1',  'Autres décaissements prévus la semaine suivante (salaires, taxes)', 'GNF'),
    indic('besoin_financement', 'Besoin de financement pour la semaine suivante', 'GNF', { kind: 'calc', calc: 'besoin_financement' }),
    indic('dettes_echues',      'Dettes fournisseurs échues (fin de semaine)', 'GNF'),
    indic('fonds_holding',      'Fonds demandés à la Holding', 'GNF'),
  ],
};

// Faits marquants / alertes / décisions attendues (repeat, identique partout)
const SECTION_ALERTES = {
  key: 'alertes',
  titre: 'Faits marquants, alertes et décisions attendues',
  type: 'repeat',
  note: 'À présenter en réunion : au plus 5 points, classés par impact.',
  max: 5,
  columns: [
    { key: 'sujet',       label: 'Sujet', kind: 'input' },
    { key: 'impact',      label: 'Impact (GNF, quantités, jours)', kind: 'input' },
    { key: 'action',      label: 'Action engagée ou proposée', kind: 'input' },
    { key: 'responsable', label: 'Responsable', kind: 'input' },
    { key: 'echeance',    label: 'Échéance', kind: 'input' },
    { key: 'decision_dg', label: 'Décision DG requise', kind: 'input' },
    { key: 'statut',      label: 'Statut', kind: 'input' },
  ],
};

// =============================================================================
// GABARIT « PRODUCTION » (BU Lait, Yaourt, Tomate, Mayonnaise — SOGUIPAL)
// =============================================================================
const GABARIT_PRODUCTION = {
  key: 'production',
  label: 'Production',
  sections: [
    {
      key: 'production',
      titre: 'Production de la semaine',
      type: 'repeat',
      note: 'Saisir la capacité journalière par référence/format. Total prérempli depuis le relevé de production.',
      columns: [
        { key: 'reference',     label: 'Référence', kind: 'label' },
        { key: 'unite',         label: 'Unité', kind: 'label' },
        { key: 'capacite_jour', label: 'Capacité / jour', kind: 'input' },
        { key: 'total',         label: 'Total semaine', kind: 'calc', daily: true, source: 'production' },
        { key: 'objectif',      label: 'Objectif semaine', kind: 'const' },
        { key: 'pct',           label: '% réalisation', kind: 'calc', calc: 'pct', unit: '%' },
        { key: 'absorption',    label: 'Taux d’absorption de capacité', kind: 'calc', calc: 'absorption', unit: '%' },
        { key: 'non_conformes', label: 'Non conformes semaine', kind: 'input' },
        { key: 'taux_nc',       label: 'Taux de non-conformité', kind: 'calc', calc: 'taux_nc', unit: '%' },
      ],
    },
    {
      key: 'consommations',
      titre: 'Consommations matières et pertes de la semaine',
      type: 'repeat',
      note: 'Consommation théorique = quantité produite × nomenclature (recette). Taux de perte = (réel − théorique) ÷ théorique.',
      columns: [
        { key: 'matiere',      label: 'Matière / emballage', kind: 'label' },
        { key: 'unite',        label: 'Unité', kind: 'label' },
        { key: 'theorique',    label: 'Consommation théorique semaine', kind: 'input' },
        { key: 'reel',         label: 'Consommation réelle semaine', kind: 'input' },
        { key: 'ecart',        label: 'Écart', kind: 'calc', calc: 'ecart_conso' },
        { key: 'taux_perte',   label: 'Taux de perte', kind: 'calc', calc: 'taux_perte', unit: '%' },
        { key: 'seuil_tolere', label: 'Seuil toléré', kind: 'const', unit: '%' },
        { key: 'alerte',       label: 'Alerte', kind: 'calc', calc: 'alerte_perte' },
        { key: 'commentaire',  label: 'Commentaire / cause', kind: 'input' },
      ],
    },
    {
      key: 'stocks',
      titre: 'Stocks de la semaine',
      type: 'repeat',
      note: 'Stock fin = stock du lundi + entrées − sorties, à rapprocher de l’inventaire du samedi. Couverture = stock fin ÷ sorties moyennes par jour travaillé. Prérempli depuis le grand livre de stock.',
      columns: [
        { key: 'article',    label: 'Article', kind: 'label' },
        { key: 'categorie',  label: 'Catégorie', kind: 'label' },
        { key: 'unite',      label: 'Unité', kind: 'label' },
        { key: 'debut',      label: 'Stock début semaine (lundi)', kind: 'input', source: 'stock' },
        { key: 'entrees',    label: 'Entrées semaine', kind: 'input', source: 'stock' },
        { key: 'sorties',    label: 'Sorties semaine', kind: 'input', source: 'stock' },
        { key: 'fin',        label: 'Stock fin semaine (samedi)', kind: 'calc', calc: 'stock_fin' },
        { key: 'sorties_moy',label: 'Sorties moy. / jour', kind: 'calc', calc: 'sorties_moy' },
        { key: 'couverture', label: 'Couverture (jours)', kind: 'calc', calc: 'couverture' },
        { key: 'stock_min',  label: 'Stock minimum', kind: 'const' },
        { key: 'alerte',     label: 'Alerte', kind: 'calc', calc: 'alerte_stock' },
      ],
    },
    SECTION_CARBURANT,
    {
      key: 'ventes',
      titre: 'Ventes et créances clients',
      type: 'fixed',
      note: 'Objectif hebdomadaire de CA = budget annuel ÷ 52.',
      columns: INDIC_COLS,
      lines: [
        indic('ca_facture',      'Chiffre d’affaires facturé', 'GNF', { source: 'ventes' }),
        indic('quantites',       'Quantités vendues', 'cartons', { source: 'ventes' }),
        indic('encaissements',   'Encaissements clients', 'GNF'),
        indic('creances',        'Créances clients totales (fin de journée)', 'GNF'),
        indic('creances_30j',    'dont créances échues de plus de 30 jours', 'GNF'),
        indic('retours',         'Retours clients', 'cartons'),
        indic('cmd_non_livrees', 'Commandes clients non livrées (fin de journée)', 'cartons'),
      ],
    },
    SECTION_TRESORERIE,
    {
      key: 'mqsp',
      titre: 'Maintenance, qualité, sécurité et personnel',
      type: 'fixed',
      columns: INDIC_COLS,
      lines: [
        indic('arret_pannes',      'Temps d’arrêt pour pannes', 'heures'),
        indic('nb_pannes',         'Nombre de pannes', 'nombre'),
        indic('temps_ouverture',   'Temps d’ouverture prévu des équipements', 'heures'),
        indic('disponibilite',     'Disponibilité des équipements', '%', { kind: 'calc', calc: 'disponibilite' }),
        indic('prev_realisees',    'Interventions préventives réalisées', 'nombre'),
        indic('prev_planifiees',   'Interventions préventives planifiées', 'nombre'),
        indic('taux_maintenance',  'Taux de réalisation du planning de maintenance', '%', { kind: 'calc', calc: 'taux_maintenance' }),
        indic('lots_nc',           'Lots non conformes', 'nombre'),
        indic('reclamations',      'Réclamations clients', 'nombre'),
        indic('accidents',         'Accidents du travail', 'nombre'),
        indic('presque_accidents', 'Presque-accidents signalés', 'nombre'),
        indic('effectif_inscrit',  'Effectif inscrit', 'personnes'),
        indic('effectif_present',  'Effectif présent', 'personnes'),
        indic('absenteisme',       'Taux d’absentéisme', '%', { kind: 'calc', calc: 'absenteisme' }),
        indic('heures_sup',        'Heures supplémentaires', 'heures'),
      ],
    },
    {
      key: 'indicateurs_metier',
      titre: 'Indicateurs spécifiques du métier',
      type: 'repeat',
      note: 'Indicateurs propres à l’unité (liste des indicateurs de performance – Production).',
      columns: [
        { key: 'indicateur',  label: 'Indicateur', kind: 'input' },
        { key: 'mode_calcul', label: 'Mode de calcul', kind: 'input' },
        { key: 'valeur',      label: 'Moyenne de la semaine', kind: 'input' },
        { key: 'cible',       label: 'Cible', kind: 'input' },
        { key: 'commentaire', label: 'Commentaire / action', kind: 'input' },
      ],
    },
    SECTION_ALERTES,
  ],
};

// =============================================================================
// GABARIT « NÉGOCE » (BU Négoce — CCG)
// =============================================================================
const GABARIT_NEGOCE = {
  key: 'negoce',
  label: 'Négoce',
  sections: [
    {
      key: 'ventes_produit',
      titre: 'Ventes de la semaine (quantités)',
      type: 'repeat',
      columns: [
        { key: 'produit', label: 'Produit', kind: 'label' },
        { key: 'unite',   label: 'Unité', kind: 'label' },
        { key: 'total',   label: 'Total semaine', kind: 'input', source: 'ventes' },
      ],
    },
    {
      key: 'stocks_rotation_ca',
      titre: 'Stocks, rotation et chiffre d’affaires de la semaine',
      type: 'repeat',
      note: 'Objectif hebdomadaire de CA = budget annuel ÷ 52 par produit.',
      columns: [
        { key: 'produit',     label: 'Produit', kind: 'label' },
        { key: 'debut',       label: 'Stock début semaine (lundi)', kind: 'input', source: 'stock' },
        { key: 'arrivages',   label: 'Arrivages semaine', kind: 'input', source: 'stock' },
        { key: 'ventes',      label: 'Ventes semaine', kind: 'input', source: 'stock' },
        { key: 'fin',         label: 'Stock fin semaine (samedi)', kind: 'calc', calc: 'stock_fin_negoce' },
        { key: 'ventes_moy',  label: 'Ventes moy. / jour', kind: 'calc', calc: 'ventes_moy' },
        { key: 'couverture',  label: 'Couverture (jours)', kind: 'calc', calc: 'couverture_negoce' },
        { key: 'ca_semaine',  label: 'CA de la semaine (GNF)', kind: 'input', source: 'ventes' },
        { key: 'objectif_ca', label: 'Objectif CA semaine (GNF)', kind: 'const' },
        { key: 'pct',         label: '% réalisation', kind: 'calc', calc: 'pct_ca', unit: '%' },
        { key: 'commentaire', label: 'Commentaire', kind: 'input' },
      ],
    },
    {
      key: 'appros',
      titre: 'Approvisionnements en cours (imports)',
      type: 'repeat',
      columns: [
        { key: 'commande',    label: 'Commande / conteneur', kind: 'input' },
        { key: 'produit',     label: 'Produit', kind: 'input' },
        { key: 'fournisseur', label: 'Fournisseur', kind: 'input' },
        { key: 'quantite',    label: 'Quantité (cartons)', kind: 'input' },
        { key: 'montant',     label: 'Montant (devise ou GNF)', kind: 'input' },
        { key: 'date_arrivee',label: 'Date d’arrivée prévue', kind: 'input' },
        { key: 'statut',      label: 'Statut', kind: 'input' },
        { key: 'commentaire', label: 'Commentaire', kind: 'input' },
      ],
    },
    {
      key: 'ca_marge_creances',
      titre: 'Chiffre d’affaires, marge et créances',
      type: 'fixed',
      columns: INDIC_COLS,
      lines: [
        indic('ca_facture',    'Chiffre d’affaires facturé', 'GNF', { source: 'ventes' }),
        indic('cout_achat',    'Coût d’achat des marchandises vendues', 'GNF'),
        indic('marge_brute',   'Marge brute', 'GNF', { kind: 'calc', calc: 'marge_brute' }),
        indic('encaissements', 'Encaissements clients', 'GNF'),
        indic('creances',      'Créances clients totales (fin de journée)', 'GNF'),
        indic('creances_30j',  'dont créances échues de plus de 30 jours', 'GNF'),
        indic('retours',       'Retours clients', 'cartons'),
      ],
    },
    SECTION_CARBURANT,
    SECTION_TRESORERIE,
    SECTION_ALERTES,
  ],
};

// =============================================================================
// GABARIT « IMMOBILIER » (BU PBIC — Plaza Mall de Kipé)
// =============================================================================
const GABARIT_IMMOBILIER = {
  key: 'immobilier',
  label: 'Immobilier / centre commercial',
  sections: [
    {
      key: 'occupation',
      titre: 'Occupation et loyers',
      type: 'repeat',
      note: 'Loyers mensuels à confirmer avec les baux signés.',
      columns: [
        { key: 'lot',            label: 'Lot / emplacement', kind: 'label' },
        { key: 'locataire',      label: 'Locataire', kind: 'input' },
        { key: 'surface',        label: 'Surface (m²)', kind: 'input' },
        { key: 'statut',         label: 'Statut', kind: 'input' },
        { key: 'loyer_mensuel',  label: 'Loyer mensuel (GNF)', kind: 'const' },
        { key: 'facture_mois',   label: 'Facturé du mois (GNF)', kind: 'input' },
        { key: 'encaisse_sem',   label: 'Encaissé cette semaine (GNF)', kind: 'input' },
        { key: 'encaisse_mois',  label: 'Encaissé depuis le début du mois (GNF)', kind: 'input' },
        { key: 'reste_mois',     label: 'Reste à encaisser du mois', kind: 'calc', calc: 'reste_mois' },
        { key: 'impayes',        label: 'Impayés antérieurs (GNF)', kind: 'input' },
        { key: 'fin_bail',       label: 'Fin du bail', kind: 'input' },
        { key: 'commentaire',    label: 'Commentaire', kind: 'input' },
      ],
    },
    {
      key: 'activite',
      titre: 'Activité du centre',
      type: 'fixed',
      columns: INDIC_COLS,
      lines: [
        indic('charges_refacturees', 'Charges refacturées aux locataires (énergie, entretien)', 'GNF'),
        indic('reclamations',        'Réclamations de locataires', 'nombre'),
        indic('visites_prospects',   'Visites de prospects pour les lots vacants', 'nombre'),
        indic('frequentation',       'Fréquentation du centre (si comptage)', 'visiteurs'),
      ],
    },
    SECTION_CARBURANT,
    {
      key: 'maintenance',
      titre: 'Maintenance, sécurité et travaux',
      type: 'fixed',
      columns: INDIC_COLS,
      lines: [
        indic('prev_realisees',   'Interventions préventives réalisées', 'nombre'),
        indic('prev_planifiees',  'Interventions préventives planifiées', 'nombre'),
        indic('taux_maintenance', 'Taux de réalisation du planning de maintenance', '%', { kind: 'calc', calc: 'taux_maintenance' }),
        indic('incidents_tech',   'Incidents techniques (ascenseurs, climatisation, groupes, eau)', 'nombre'),
        indic('indispo_equip',    'Durée d’indisponibilité des équipements communs', 'heures'),
        indic('incidents_secu',   'Incidents de sécurité et de sûreté', 'nombre'),
        indic('depenses_travaux', 'Dépenses engagées sur les travaux en cours', 'GNF'),
        indic('effectif_present', 'Effectif présent (personnel et prestataires)', 'personnes'),
      ],
    },
    SECTION_TRESORERIE,
    SECTION_ALERTES,
  ],
};

const GABARITS = {
  production: GABARIT_PRODUCTION,
  negoce: GABARIT_NEGOCE,
  immobilier: GABARIT_IMMOBILIER,
};

const GABARIT_KEYS = Object.keys(GABARITS);

function getGabarit(key) {
  return GABARITS[key] || null;
}

module.exports = { GABARITS, GABARIT_KEYS, getGabarit, INDIC_COLS };
