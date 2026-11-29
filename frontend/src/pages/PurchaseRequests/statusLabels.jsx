export const STATUS_LABELS = {
  brouillon: 'Brouillon',
  en_attente_validation_besoin: 'En attente de validation (expression de besoin)',
  soumise: 'Soumise',
  en_analyse_achat: 'En analyse achat',
  devis_en_cours: 'Devis en cours',
  devis_selectionne: 'Devis sélectionné',
  en_validation: 'En validation',
  en_validation_dga: 'En validation DGA (après Finances)',
  validee: 'Validée',
  rejetee: 'Refusée',
  bon_commande_genere: 'Bon de commande généré',
  annulee: 'Annulée',
};

export const STATUS_ORDER = [
  'brouillon', 'en_attente_validation_besoin', 'soumise', 'en_analyse_achat', 'devis_en_cours', 'devis_selectionne',
  'en_validation', 'en_validation_dga', 'validee', 'bon_commande_genere', 'rejetee', 'annulee',
];

// Renvoie vers les tokens --status-* (index.css), theme-aware (clair/sombre) — plutôt que des
// hex figés qui resteraient identiques (et trop clairs) en mode sombre.
export const STATUS_COLORS = {
  brouillon: { bg: 'var(--status-neutral-bg)', fg: 'var(--status-neutral-fg)' },
  en_attente_validation_besoin: { bg: 'var(--status-violet-bg)', fg: 'var(--status-violet-fg)' },
  soumise: { bg: 'var(--status-blue-bg)', fg: 'var(--status-blue-fg)' },
  en_analyse_achat: { bg: 'var(--status-blue-bg)', fg: 'var(--status-blue-fg)' },
  devis_en_cours: { bg: 'var(--status-amber-bg)', fg: 'var(--status-amber-fg)' },
  devis_selectionne: { bg: 'var(--status-amber-bg)', fg: 'var(--status-amber-fg)' },
  en_validation: { bg: 'var(--status-indigo-bg)', fg: 'var(--status-indigo-fg)' },
  en_validation_dga: { bg: 'var(--status-violet-bg)', fg: 'var(--status-violet-fg)' },
  validee: { bg: 'var(--status-green-bg)', fg: 'var(--status-green-fg)' },
  rejetee: { bg: 'var(--status-red-bg)', fg: 'var(--status-red-fg)' },
  bon_commande_genere: { bg: 'var(--status-green-bg)', fg: 'var(--status-green-fg)' },
  annulee: { bg: 'var(--status-neutral-bg)', fg: 'var(--status-neutral-fg)' },
};

import { useI18n } from '../../i18n/I18nContext';

export function StatusBadge({ status }) {
  const { t } = useI18n();
  const c = STATUS_COLORS[status] || STATUS_COLORS.brouillon;
  return (
    <span className="badge" style={{ background: c.bg, color: c.fg }}>
      {t('pstatus.' + status)}
    </span>
  );
}

// ─── Priorité d'une demande d'achat ────────────────────────────────────────
// Du moins au plus urgent. Le rang sert au tri (file d'attente achats : plus urgent en tête).
export const PRIORITY_ORDER = ['critique', 'haute', 'normale', 'basse'];
export const PRIORITY_RANK = { critique: 4, haute: 3, normale: 2, basse: 1 };
export const DEFAULT_PRIORITY = 'normale';

// Couleurs theme-aware (tokens --status-*) : basse = calme (gris), normale = bleu doux,
// haute = ambre, critique = rouge.
export const PRIORITY_COLORS = {
  basse: { bg: 'var(--status-neutral-bg)', fg: 'var(--status-neutral-fg)' },
  normale: { bg: 'var(--status-blue-bg)', fg: 'var(--status-blue-fg)' },
  haute: { bg: 'var(--status-amber-bg)', fg: 'var(--status-amber-fg)' },
  critique: { bg: 'var(--status-red-bg)', fg: 'var(--status-red-fg)' },
};

export function PriorityBadge({ priorite }) {
  const { t } = useI18n();
  const p = priorite || DEFAULT_PRIORITY;
  const c = PRIORITY_COLORS[p] || PRIORITY_COLORS.normale;
  return (
    <span className="badge" style={{ background: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>
      {t('ppriority.' + p)}
    </span>
  );
}
