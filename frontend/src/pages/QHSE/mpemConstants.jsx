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

// ── Volet B — réceptions & lots ───────────────────────────────────────────────
export const REC_STATUTS = [
  ['enregistree', 'Enregistrée', '#0891b2'],
  ['en_controle', 'En contrôle', '#d97706'],
  ['cloturee', 'Clôturée', '#334155'],
];
export const LOT_STATUTS = {
  reception_enregistree: ['Réception enregistrée', '#6b7280'],
  en_attente_controle: ['En attente de contrôle', '#d97706'],
  controle_en_cours: ['Contrôle en cours', '#2563eb'],
  bloque: ['Bloqué / en attente', '#d97706'],
  libere: ['Libéré', '#16a34a'],
  rejete: ['Rejeté', '#dc2626'],
  derogation: ['Accepté sous dérogation', '#65a30d'],
};
export const LOT_DECISIONS = [
  ['libere', 'Libéré / accepté'],
  ['bloque', 'Bloqué / en attente'],
  ['rejete', 'Rejeté'],
  ['derogation', 'Accepté sous dérogation'],
];
export const CONF = {
  conforme: ['Conforme', '#16a34a'], non_conforme: ['Non conforme', '#dc2626'], a_verifier: ['À vérifier', '#d97706'],
};

function Pill({ label, color }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 12,
      fontWeight: 600, color: '#fff', background: color, whiteSpace: 'nowrap',
    }}>{label}</span>
  );
}

export function StatutBadge({ statut }) {
  return <Pill label={STATUT_LBL[statut] || statut} color={STATUT_COLOR[statut] || '#6b7280'} />;
}

export function LotStatutBadge({ statut }) {
  const [lbl, c] = LOT_STATUTS[statut] || [statut, '#6b7280'];
  return <Pill label={lbl} color={c} />;
}

export function ConfBadge({ v }) {
  const [lbl, c] = CONF[v] || ['—', '#9ca3af'];
  return <span style={{ color: c, fontWeight: 600, fontSize: 12 }}>{lbl}</span>;
}

// Conformité synthétisée au niveau d'une réception (Volet B) : agrège les lots.
export const REC_CONF = {
  conforme: ['Conforme', '#16a34a'],
  non_conforme: ['Non conforme', '#dc2626'],
  en_attente: ['En attente', '#d97706'],
};

export function RecConfBadge({ v }) {
  if (!v) return <span className="muted">—</span>;
  const [lbl, c] = REC_CONF[v] || [v, '#6b7280'];
  return <Pill label={lbl} color={c} />;
}
