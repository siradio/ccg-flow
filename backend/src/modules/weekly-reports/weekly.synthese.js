// =============================================================================
// Synthèse Groupe : extrait de chaque rapport (sections déjà calculées) la ligne
// d'« indicateurs clés » du classeur, puis agrège toutes les BU d'une semaine.
// Les indicateurs clés diffèrent selon le gabarit (production / négoce / immobilier) ;
// on les ramène à un socle commun : CA, objectif CA, %CA, volume, trésorerie, gasoil, alertes.
// =============================================================================
const { getReport, listReports } = require('./weekly.service');

const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

const section = (report, key) => report.sections.find((s) => s.key === key);
const fixedVal = (report, sKey, lineKey) => {
  const s = section(report, sKey); if (!s) return null;
  const l = s.lines.find((x) => x.line_key === lineKey); return l ? num(l.data?.valeur) : null;
};
const fixedObj = (report, sKey, lineKey) => {
  const s = section(report, sKey); if (!s) return null;
  const l = s.lines.find((x) => x.line_key === lineKey); return l ? num(l.data?.objectif) : null;
};
const repeatSum = (report, sKey, col) => {
  const s = section(report, sKey); if (!s) return 0;
  return s.lines.reduce((a, l) => a + (num(l.data?.[col]) || 0), 0);
};
const repeatCount = (report, sKey, pred) => {
  const s = section(report, sKey); if (!s) return 0;
  return s.lines.filter((l) => pred(l.data || {})).length;
};

// Indicateurs clés d'un rapport (déjà calculé via getReport).
function computeKpis(report) {
  const tresorerie = fixedVal(report, 'tresorerie', 'treso_dispo');
  const gasoil = fixedVal(report, 'carburant', 'gasoil_total');
  let ca = null, objectif_ca = null, volume = null, volume_unite = '', alertes = 0, volume_label = 'Volume';

  if (report.gabarit === 'production') {
    ca = fixedVal(report, 'ventes', 'ca_facture');
    objectif_ca = fixedObj(report, 'ventes', 'ca_facture');
    volume = repeatSum(report, 'production', 'total'); volume_unite = 'u'; volume_label = 'Production';
    alertes = repeatCount(report, 'stocks', (d) => d.alerte === '⚠');
  } else if (report.gabarit === 'negoce') {
    ca = fixedVal(report, 'ca_marge_creances', 'ca_facture');
    objectif_ca = fixedObj(report, 'ca_marge_creances', 'ca_facture');
    volume = repeatSum(report, 'ventes_produit', 'total'); volume_unite = 'cartons'; volume_label = 'Ventes';
    alertes = repeatCount(report, 'stocks_rotation_ca', (d) => { const c = num(d.couverture); return c !== null && c < 15; });
  } else if (report.gabarit === 'immobilier') {
    ca = repeatSum(report, 'occupation', 'encaisse_mois');
    objectif_ca = repeatSum(report, 'occupation', 'loyer_mensuel');
    volume = section(report, 'occupation')?.lines.reduce((a, l) => a + (/lou/i.test(String(l.data?.statut || '')) ? (num(l.data?.surface) || 0) : 0), 0) || 0;
    volume_unite = 'm²'; volume_label = 'Surface louée';
    alertes = repeatCount(report, 'occupation', (d) => (d.lot || d.locataire) && !/lou/i.test(String(d.statut || '')));
  }
  const pct_ca = (ca !== null && objectif_ca) ? Math.round((ca / objectif_ca) * 1000) / 10 : null;
  return { ca, objectif_ca, pct_ca, volume, volume_unite, volume_label, tresorerie, gasoil, alertes };
}

// Synthèse d'une semaine : une ligne par BU ayant un rapport + totaux groupe.
async function synthese({ semaineDu, visibleBU = null }) {
  const headers = await listReports({ visibleBU, semaineDu });
  const rows = [];
  for (const h of headers) {
    const full = await getReport(h.id);
    const kpis = computeKpis(full);
    rows.push({
      report_id: h.id, bu_code: h.bu_code, bu_nom: h.bu_nom, directeur: h.directeur,
      gabarit: h.gabarit, statut: h.statut, ...kpis,
    });
  }
  const totals = rows.reduce((t, r) => ({
    ca: t.ca + (r.ca || 0), objectif_ca: t.objectif_ca + (r.objectif_ca || 0),
    tresorerie: t.tresorerie + (r.tresorerie || 0), gasoil: t.gasoil + (r.gasoil || 0),
    alertes: t.alertes + (r.alertes || 0),
  }), { ca: 0, objectif_ca: 0, tresorerie: 0, gasoil: 0, alertes: 0 });
  totals.pct_ca = totals.objectif_ca ? Math.round((totals.ca / totals.objectif_ca) * 1000) / 10 : null;
  const semaine_au = headers[0]?.semaine_au || null;
  return { semaine_du: semaineDu, semaine_au, rows, totals };
}

module.exports = { computeKpis, synthese };
