// Constantes partagées du Volet A (qualification MP/EM) : statuts, motifs, décisions.
export const STATUTS = [
  ['brouillon', 'Brouillon', '#6b7280'],
  ['en_attente_reception', 'En attente de réception', '#d97706'],
  ['echantillon_recu', 'Échantillon reçu', '#0891b2'],
  ['en_cours_analyse', 'En cours d\'analyse', '#2563eb'],
  ['en_attente_complement', 'En attente de complément', '#d97706'],
  ['conforme_labo', 'Conforme laboratoire', '#059669'],
  ['essai_demande', 'Essai industriel demandé', '#7c3aed'],
  ['essai_planifie', 'Essai industriel planifié', '#7c3aed'],
  ['essai_realise', 'Essai industriel réalisé', '#7c3aed'],
  ['en_attente_decision', 'En attente de décision', '#d97706'],
  ['qualifie', 'Qualifié', '#16a34a'],
  ['qualifie_reserve', 'Qualifié sous réserve', '#65a30d'],
  ['refuse', 'Refusé', '#dc2626'],
  ['cloture', 'Clôturé', '#334155'],
];
export const STATUT_LBL = Object.fromEntries(STATUTS.map(([v, l]) => [v, l]));
export const STATUT_COLOR = Object.fromEntries(STATUTS.map(([v, , c]) => [v, c]));

export const MOTIFS = [
  ['nouveau_fournisseur', 'Nouveau fournisseur'],
  ['nouvelle_reference', 'Nouvelle référence'],
  ['changement_fabricant', 'Changement de fabricant / site'],
  ['changement_formulation', 'Changement de formulation / spécification'],
  ['remplacement', 'Remplacement'],
];

export const DECISIONS = [
  ['accepte', 'Accepté — référence qualifiée'],
  ['accepte_reserve', 'Accepté sous réserve'],
  ['refuse', 'Refusé'],
  ['complement', 'Évaluation complémentaire'],
];
export const DECISION_LBL = Object.fromEntries(DECISIONS);

export function StatutBadge({ statut }) {
  const c = STATUT_COLOR[statut] || '#6b7280';
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 12,
      fontWeight: 600, color: '#fff', background: c, whiteSpace: 'nowrap',
    }}>{STATUT_LBL[statut] || statut}</span>
  );
}
