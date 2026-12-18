// =============================================================================
// Lignes de référence pré-remplies à la création d'un rapport (« comme dans Excel ») :
// produits, matières, articles de stock, lots, indicateurs métier et objectifs/seuils
// préréférencés, transcrits des onglets du classeur. Appariés à la BU par son nom/code.
//
// Les clés de colonnes correspondent exactement à celles du gabarit (weekly.gabarits.js).
// `fixed` applique des valeurs préréférencées à des lignes figées (ex. objectif de CA).
// =============================================================================

// Raccourcis de construction de lignes.
const P = (reference, unite) => ({ reference, unite });                       // production
const C = (matiere, unite, seuil) => ({ matiere, unite, ...(seuil != null ? { seuil_tolere: seuil } : {}) }); // consommations
const S = (article, categorie, unite) => ({ article, categorie, unite });     // stocks
const I = (indicateur, mode_calcul, cible) => ({ indicateur, mode_calcul, cible }); // indicateurs métier
const V = (produit, unite) => ({ produit, unite });                           // ventes produit (négoce)
const SR = (produit, objectif_ca) => ({ produit, ...(objectif_ca != null ? { objectif_ca } : {}) }); // stocks/rotation (négoce)
const LOT = (lot, locataire, surface, loyer_mensuel) => ({ lot, locataire, surface, statut: 'Loué', loyer_mensuel }); // occupation (PBIC)

// --- Matières communes stock : réutilise la liste consommations en y ajoutant la catégorie.
const PF = 'Produit fini', MP = 'Matière première', EMB = 'Emballage', PR = 'Pièce de rechange', CARB = 'Carburant';
const STOCK_TAIL = [
  S('Pièces de rechange critiques (nombre de références en rupture)', PR, 'références'),
  S('Gasoil en cuve', CARB, 'litres'),
];

const BU_SEEDS = [
  // ---------------- LAIT EN POUDRE ----------------
  {
    match: /lait|poudre/i, gabarit: 'production',
    fixed: { ventes: { ca_facture: { objectif: 3620602118 } } },
    sections: {
      production: [P('Best Milk 100 × 20 g', 'carton'), P('Better Milk 100 × 20 g', 'carton'), P('Bon Lait 100 × 22,5 g', 'carton')],
      consommations: [
        C('Lait en poudre à matière grasse végétale', 'kg', 0.2), C('Lait en poudre à matière grasse animale', 'kg', 0.2),
        C("Film d'emballage des sachets", 'kg', 0.5), C('Cartons', 'unités', 0.5),
      ],
      stocks: [
        S('Lait en poudre à matière grasse végétale', MP, 'kg'), S('Lait en poudre à matière grasse animale', MP, 'kg'),
        S("Film d'emballage des sachets", EMB, 'kg'), S('Cartons', EMB, 'unités'),
        S('Best Milk 100 × 20 g', PF, 'carton'), S('Better Milk 100 × 20 g', PF, 'carton'), S('Bon Lait 100 × 22,5 g', PF, 'carton'),
        ...STOCK_TAIL,
      ],
      indicateurs_metier: [
        I('Efficacité des conditionneuses', 'Sachets réels × 100 ÷ sachets théoriques', '> 95 %'),
        I('Conditionneuses en service', 'Machines en marche sur 17', '17'),
        I('Temps moyen de changement de référence (min)', 'Temps total de changement ÷ nombre de changements', '< 15 min'),
        I('Taux de rendement synthétique (TRS)', 'Disponibilité × performance × qualité', 'À fixer'),
      ],
    },
  },
  // ---------------- YAOURT ----------------
  {
    match: /yaourt/i, gabarit: 'production',
    fixed: { ventes: { ca_facture: { objectif: 1369922787 } } },
    sections: {
      production: [
        P('Best Yaourt Vanille 350 g', 'unités'), P('Best Yaourt Fraise 350 g', 'unités'), P('Best Yaourt Nature 350 g', 'unités'),
        P('Best Yaourt Nature 900 g', 'unités'), P('Best Yaourt Banane 125 g × 4', 'unités'), P('Best Yaourt Fraise 125 g × 4', 'unités'),
        P('Best Yaourt Vanille 125 g × 4', 'unités'), P('Best Yaourt Nature 125 g × 4', 'unités'),
        P('Best Yaourt Vanille à boire 125 ml (paquet de 25)', 'unités'), P('Best Yaourt Fraise à boire 125 ml (paquet de 25)', 'unités'),
        P('Best Yaourt Banane à boire 125 ml (paquet de 25)', 'unités'), P('Best Yaourt Nature 2,5 kg', 'unités'),
        P('Best Yaourt Vanille 170 g', 'unités'), P('Best Yaourt Fraise 170 g', 'unités'), P('Best Yaourt Nature 20 kg', 'unités'),
      ],
      consommations: [
        C('Lait en poudre', 'kg'), C('Sucre', 'kg'), C('Amidon', 'kg'), C('Arômes', 'kg'), C('Ferments lactiques', 'kg'),
        C('Pots', 'unités'), C('Opercules', 'kg'), C('Film des sachets à boire', 'kg'), C('Cartons', 'unités'),
      ],
      stocks: [
        S('Lait en poudre', MP, 'kg'), S('Sucre', MP, 'kg'), S('Amidon', MP, 'kg'), S('Arômes', MP, 'kg'), S('Ferments lactiques', MP, 'kg'),
        S('Pots', EMB, 'unités'), S('Opercules', EMB, 'kg'), S('Film des sachets à boire', EMB, 'kg'), S('Cartons', EMB, 'unités'),
        S('Best Yaourt Vanille 350 g', PF, 'unités'), S('Best Yaourt Fraise 350 g', PF, 'unités'), S('Best Yaourt Nature 350 g', PF, 'unités'),
        S('Best Yaourt Nature 900 g', PF, 'unités'), S('Best Yaourt Banane 125 g × 4', PF, 'unités'), S('Best Yaourt Fraise 125 g × 4', PF, 'unités'),
        S('Best Yaourt Vanille 125 g × 4', PF, 'unités'), S('Best Yaourt Nature 125 g × 4', PF, 'unités'),
        S('Best Yaourt Vanille à boire 125 ml (paquet de 25)', PF, 'unités'), S('Best Yaourt Fraise à boire 125 ml (paquet de 25)', PF, 'unités'),
        S('Best Yaourt Banane à boire 125 ml (paquet de 25)', PF, 'unités'), S('Best Yaourt Nature 2,5 kg', PF, 'unités'),
        S('Best Yaourt Vanille 170 g', PF, 'unités'), S('Best Yaourt Fraise 170 g', PF, 'unités'), S('Best Yaourt Nature 20 kg', PF, 'unités'),
        ...STOCK_TAIL,
      ],
      indicateurs_metier: [
        I('Production du jour (t)', 'Tonnes de yaourt fabriquées', '9 t / jour (capacité)'),
        I('Taux de fermentation réussie', 'Lots conformes (pH, température) × 100 ÷ lots fabriqués', '> 99 %'),
        I('Taux d’occupation des chambres froides', 'Volume occupé × 100 ÷ volume total', '70 à 85 %'),
        I('Température des chambres froides (°C)', 'Relevé maximum du jour', 'Selon norme qualité'),
        I('Énergie de la chaîne du froid (kWh/t)', 'kWh froid ÷ tonnes stockées', 'À minimiser'),
      ],
    },
  },
  // ---------------- TOMATE ----------------
  {
    match: /tomate/i, gabarit: 'production',
    fixed: { ventes: { ca_facture: { objectif: 683517214 } } },
    sections: {
      production: [P('Best Tomato 100 × 50 g', 'carton'), P('Best Tomato pot 200 g', 'carton'), P('Best Tomato pot 2,5 kg', 'carton')],
      consommations: [
        C('Tomate triple concentré', 'kg'), C('Sucre', 'kg'), C('Sel', 'kg'),
        C('Autres ingrédients (fibre, maltodextrine, additifs)', 'kg'), C('Film Volpak et multipiste', 'kg', 0.3), C('Cartons', 'unités'),
      ],
      stocks: [
        S('Tomate triple concentré', MP, 'kg'), S('Sucre', MP, 'kg'), S('Sel', MP, 'kg'),
        S('Autres ingrédients (fibre, maltodextrine, additifs)', MP, 'kg'), S('Film Volpak et multipiste', EMB, 'kg'), S('Cartons', EMB, 'unités'),
        S('Best Tomato 100 × 50 g', PF, 'carton'), S('Best Tomato pot 200 g', PF, 'carton'), S('Best Tomato pot 2,5 kg', PF, 'carton'),
        ...STOCK_TAIL,
      ],
    },
  },
  // ---------------- MAYONNAISE ----------------
  {
    match: /mayo/i, gabarit: 'production',
    fixed: { ventes: { ca_facture: { objectif: 2260810391 } } },
    sections: {
      production: [
        P('Best Mayo 2 × 5 L', 'carton'), P('Best Mayo 12 × 500 g', 'carton'), P('Best Mayo 24 × 200 g', 'carton'),
        P('Jadida 2 × 5 L', 'carton'), P('Jadida 12 × 850 ml', 'carton'), P('Jadida 12 × 480 ml', 'carton'),
      ],
      consommations: [
        C('Huile', 'kg', 1.0), C('Stabilisant', 'kg', 1.0), C('Vinaigre', 'kg', 1.0), C('Sucre', 'kg'), C('Sel', 'kg'),
        C('Autres ingrédients (antioxydant, conservateurs)', 'kg'), C('Pots, bouteilles et seaux', 'unités'),
        C('Couvercles et étiquettes', 'unités'), C('Cartons', 'unités'),
      ],
      stocks: [
        S('Huile', MP, 'kg'), S('Stabilisant', MP, 'kg'), S('Vinaigre', MP, 'kg'), S('Sucre', MP, 'kg'), S('Sel', MP, 'kg'),
        S('Autres ingrédients (antioxydant, conservateurs)', MP, 'kg'), S('Pots, bouteilles et seaux', EMB, 'unités'),
        S('Couvercles et étiquettes', EMB, 'unités'), S('Cartons', EMB, 'unités'),
        S('Best Mayo 2 × 5 L', PF, 'carton'), S('Best Mayo 12 × 500 g', PF, 'carton'), S('Best Mayo 24 × 200 g', PF, 'carton'),
        S('Jadida 2 × 5 L', PF, 'carton'), S('Jadida 12 × 850 ml', PF, 'carton'), S('Jadida 12 × 480 ml', PF, 'carton'),
        ...STOCK_TAIL,
      ],
      indicateurs_metier: [
        I('Nombre de mélanges réalisés', 'Batches du jour', 'Selon planning'),
        I('Taux d’homogénéisation réussie', 'Lots sans séparation huile / eau × 100 ÷ lots', '> 99,5 %'),
        I('Rendement des mélangeurs', 'kg produits × 100 ÷ capacité théorique', '> 90 %'),
        I('Performance des lignes de conditionnement', 'Quantité produite × 100 ÷ capacité de la ligne', '> 85 %'),
        I('Consommation spécifique d’huile', 'kg d’huile ÷ kg de mayonnaise', 'Recette ± 1 %'),
      ],
    },
  },
  // ---------------- NÉGOCE ----------------
  {
    match: /n[ée]goce/i, gabarit: 'negoce',
    fixed: { ca_marge_creances: { ca_facture: { objectif: 5002158839 }, cout_achat: { objectif: 3792717623 } } },
    sections: {
      ventes_produit: [
        V('Margarine Jadida 450 g', 'carton'), V('Margarine Jadida 900 g', 'carton'), V('Margarine Jadida 2,5 kg', 'carton'),
        V('Margarine Jadida 4,5 kg', 'carton'), V('Better Milk lait évaporé', 'carton'), V('Thé vert Tour de Dragon', 'carton'),
        V('Golden Victoria GV 24/50', 'carton'), V('Golden Victoria GV 12/100', 'carton'), V('Solus IPR 25 kg', 'carton'),
      ],
      stocks_rotation_ca: [
        SR('Margarine Jadida 450 g', 868318123), SR('Margarine Jadida 900 g', 797913950), SR('Margarine Jadida 2,5 kg', 552884615),
        SR('Margarine Jadida 4,5 kg', 963168188), SR('Better Milk lait évaporé', 475961538), SR('Thé vert Tour de Dragon', 201067464),
        SR('Golden Victoria GV 24/50', 96927966), SR('Golden Victoria GV 12/100'), SR('Solus IPR 25 kg', 1045916994),
      ],
    },
  },
  // ---------------- PBIC (Plaza Mall) ----------------
  {
    match: /pbic|plaza/i, gabarit: 'immobilier',
    sections: {
      occupation: [
        LOT('Sous-sol', 'K&L Company SARL', 1000, 76540000), LOT('Rez-de-chaussée', 'K&L Company SARL', 1000, 76540000),
        LOT('Niveau 1', 'K&L Company SARL', 1000, 76540000), LOT('Niveau 2', 'K&L Company SARL', 1648.2, 126153228),
        LOT('Agence bancaire', 'Djama Bank', 150, 33375000), LOT('Agence bancaire', 'BSIC', 150, 33375000),
        LOT('Bâtiment Holding – rez-de-chaussée', '', 300, 53400000), LOT('Bâtiment Holding – niveau 1', '', 500, 89000000),
        LOT('Bâtiment Holding – niveau 2', '', 500, 53400000),
      ],
    },
  },
];

// Renvoie le seed correspondant à la BU (nom/code) et au gabarit, ou null.
// Appariement robuste : on filtre d'abord par gabarit. Négoce et immobilier n'ont
// qu'un seul modèle → appliqué quel que soit le nom de la BU. La production a 4 BU
// distinctes → on les départage par motif sur le nom/code (bu_lait, bu_yaourt…).
function getBuSeed(buNom, buCode, gabarit) {
  const candidates = BU_SEEDS.filter((s) => s.gabarit === gabarit);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  const hay = `${buNom || ''} ${buCode || ''}`;
  return candidates.find((s) => s.match.test(hay)) || null;
}

module.exports = { getBuSeed };
