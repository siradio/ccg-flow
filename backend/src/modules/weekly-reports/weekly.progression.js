// =============================================================================
// Rapports de PROGRESSION du module « Rapport hebdomadaire BU ».
// À partir des rapports déjà saisis (aucune ressaisie), on construit :
//   - une série multi-semaines PAR BU : CA, objectif, %objectif, volume, trésorerie,
//     gasoil, alertes, semaine après semaine ;
//   - le profil JOURNALIER (lun→dim) de production de chaque semaine (détail total_jN) ;
//   - la série consolidée GROUPE (somme des BU par semaine).
// Cloisonné : `visibleBU` restreint aux BU autorisées ; `businessUnitId` cible une BU.
// =============================================================================
const { listReports, getReport } = require('./weekly.service');
const { computeKpis } = require('./weekly.synthese');

// Profil journalier de production d'un rapport : somme des total_jN (j0=lundi … j6=dimanche)
// sur la section de flux (production ou ventes_produit pour le négoce).
function dailyProfile(report) {
  const sec = (report.sections || []).find((s) => s.key === 'production' || s.key === 'ventes_produit');
  const days = [0, 0, 0, 0, 0, 0, 0];
  if (sec) for (const l of sec.lines) for (let i = 0; i < 7; i++) {
    const v = Number(l.data?.[`total_j${i}`]);
    if (Number.isFinite(v)) days[i] += v;
  }
  return days;
}

// Garde les champs utiles d'un point de série.
const pickPoint = (r) => ({
  semaine_du: r.semaine_du, semaine_au: r.semaine_au,
  ca: r.ca, objectif_ca: r.objectif_ca, pct_ca: r.pct_ca,
  volume: r.volume, volume_unite: r.volume_unite, volume_label: r.volume_label,
  tresorerie: r.tresorerie, gasoil: r.gasoil, alertes: r.alertes,
  daily: r.daily, inclut_dimanche: r.inclut_dimanche,
});

async function progression({ visibleBU = null, businessUnitId = null, weeks = 8 } = {}) {
  const headers = await listReports({ visibleBU, businessUnitId }); // triés semaine_du DESC
  // N dernières semaines distinctes (ordre chronologique croissant pour l'affichage).
  const semaines = [...new Set(headers.map((h) => String(h.semaine_du).slice(0, 10)))].sort().slice(-weeks);
  const inSet = new Set(semaines);
  const kept = headers.filter((h) => inSet.has(String(h.semaine_du).slice(0, 10)));

  // KPI + profil journalier par rapport.
  const byReport = [];
  for (const h of kept) {
    const full = await getReport(h.id);
    const k = computeKpis(full);
    byReport.push({
      bu_id: h.business_unit_id, bu_code: h.bu_code, bu_nom: h.bu_nom, gabarit: h.gabarit,
      semaine_du: String(h.semaine_du).slice(0, 10), semaine_au: String(h.semaine_au).slice(0, 10),
      inclut_dimanche: !!h.inclut_dimanche, daily: dailyProfile(full), ...k,
    });
  }

  // Série PAR BU.
  const buMap = new Map();
  for (const r of byReport) {
    if (!buMap.has(r.bu_id)) buMap.set(r.bu_id, { bu_id: r.bu_id, bu_code: r.bu_code, bu_nom: r.bu_nom, gabarit: r.gabarit, points: [] });
    buMap.get(r.bu_id).points.push(pickPoint(r));
  }
  const bus = [...buMap.values()].sort((a, b) => a.bu_nom.localeCompare(b.bu_nom));
  for (const b of bus) b.points.sort((a, c) => a.semaine_du.localeCompare(c.semaine_du));

  // Série GROUPE (somme par semaine).
  const gm = new Map();
  for (const r of byReport) {
    let g = gm.get(r.semaine_du);
    if (!g) { g = { semaine_du: r.semaine_du, semaine_au: r.semaine_au, ca: 0, objectif_ca: 0, tresorerie: 0, gasoil: 0, alertes: 0 }; gm.set(r.semaine_du, g); }
    g.ca += r.ca || 0; g.objectif_ca += r.objectif_ca || 0;
    g.tresorerie += r.tresorerie || 0; g.gasoil += r.gasoil || 0; g.alertes += r.alertes || 0;
  }
  const groupe = [...gm.values()].sort((a, b) => a.semaine_du.localeCompare(b.semaine_du))
    .map((g) => ({ ...g, pct_ca: g.objectif_ca ? Math.round((g.ca / g.objectif_ca) * 1000) / 10 : null }));

  return { semaines, bus, groupe };
}

module.exports = { progression, dailyProfile };
