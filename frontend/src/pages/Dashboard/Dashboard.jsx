import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasModuleAccess, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import Loading from '../../components/Loading';
import EmptyState from '../../components/EmptyState';
import { useFete } from '../../hooks/useFete';
import { STATUS_LABELS, STATUS_ORDER, STATUS_COLORS } from '../PurchaseRequests/statusLabels.jsx';

function greetingKey() {
  const h = new Date().getHours();
  if (h >= 5 && h < 18) return 'dash.greetingMorning';
  return 'dash.greetingEvening';
}

// Codes de rôle → clé de traduction (l'affichage passe par t() ; le code stocké reste inchangé).
const ROLE_LABEL_KEYS = {
  service_achat: 'dash.role.service_achat',
  controle_gestion: 'dash.role.controle_gestion',
  finances: 'dash.role.finances',
  validateur_besoin: 'dash.role.validateur_besoin',
};

const REFERENTIAL_KPIS = [
  { key: 'employees', labelKey: 'refx.nav.employees', to: '/employees' },
  { key: 'products', labelKey: 'refx.nav.products', to: '/referentials/products' },
  { key: 'suppliers', labelKey: 'refx.nav.suppliers', to: '/referentials/suppliers' },
  { key: 'sites', labelKey: 'refx.nav.sites', to: '/referentials/sites' },
  { key: 'warehouses', labelKey: 'refx.nav.warehouses', to: '/referentials/warehouses' },
  { key: 'machines', labelKey: 'refx.nav.machines', to: '/referentials/machines' },
  { key: 'users', labelKey: 'nav.users', to: '/admin/users' },
];

const CONTRAT_COLOR = 'var(--color-primary)';
const STATUT_COLORS_RH = {
  actif: { bg: 'var(--status-green-bg)', fg: 'var(--status-green-fg)' },
  inactif: { bg: 'var(--status-neutral-bg)', fg: 'var(--status-neutral-fg)' },
  sorti: { bg: 'var(--status-red-bg)', fg: 'var(--status-red-fg)' },
};

// Onglets du dashboard — "Vue globale" toujours proposée (contenu conditionné en interne à
// kpi.global), les 3 autres n'apparaissent que si leur sous-module KPI est accordé. Ajouter un
// futur domaine (Logistique, Production...) = une entrée ici + son composant *Kpi + sa route
// backend /api/kpi/<domaine> — même schéma que Achats/RH/Stock, aucune autre restructuration.
const DOMAIN_TABS = [
  { key: 'global', labelKey: 'dash.tab.global' },
  { key: 'achats', labelKey: 'dash.tab.achats', subModule: 'kpi.achats' },
  { key: 'rh', labelKey: 'dash.tab.rh', subModule: 'kpi.rh' },
  { key: 'stock', labelKey: 'dash.tab.stock', subModule: 'kpi.stock' },
  { key: 'qhse', labelKey: 'dash.tab.qhse', subModule: 'qhse.dashboard' },
];

function BarList({ entries, max, colorFor }) {
  const { t } = useI18n();
  const safeMax = Math.max(1, max ?? Math.max(...entries.map(e => e.count), 1));
  if (entries.length === 0) return <p className="empty-row">{t('dash.noData')}</p>;
  return (
    <div>
      {entries.map(e => (
        <div key={e.label} className="bar-row">
          <span className="bar-label">{e.label}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(e.count / safeMax) * 100}%`, background: colorFor ? colorFor(e.label) : 'var(--color-primary)' }} />
          </div>
          <span className="bar-count">{e.count}</span>
        </div>
      ))}
    </div>
  );
}

function objectToEntries(obj) {
  return Object.entries(obj || {}).map(([label, count]) => ({ label, count }));
}

// Ligne brisée simple sur les 7 derniers jours — pas de bibliothèque de graphiques pour un
// indicateur aussi petit, juste un polyline mis à l'échelle du min/max de la série.
function Sparkline({ values, color }) {
  if (!values || values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${26 - ((v - min) / range) * 24}`)
    .join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// trend = { total, delta, sparkline } sur 7 jours vs les 7 précédents (dashboard.service.js) —
// des compteurs d'événements réellement datés (création, génération de BC), jamais de valeur
// inventée pour "faire joli".
function TrendTile({ to, label, trend, color }) {
  const up = trend.delta >= 0;
  return (
    <Link to={to} className="card kpi-tile">
      <div className="kpi-tile-eyebrow">{label}</div>
      <div className="kpi-tile-row">
        <span className="kpi-tile-value">{trend.total}</span>
        {trend.delta !== 0 && (
          <span className={`kpi-tile-delta ${up ? 'up' : 'down'}`}>{up ? '+' : ''}{trend.delta}</span>
        )}
      </div>
      <Sparkline values={trend.sparkline} color={color} />
    </Link>
  );
}

function StatusBars({ byStatus }) {
  const { t } = useI18n();
  const max = Math.max(1, ...Object.values(byStatus));
  const entries = STATUS_ORDER.filter(s => byStatus[s]);
  if (entries.length === 0) return <p className="empty-row">{t('dash.noData')}</p>;
  return (
    <div>
      {entries.map(s => {
        const c = STATUS_COLORS[s] || STATUS_COLORS.brouillon;
        const count = byStatus[s];
        return (
          <div key={s} className="bar-row">
            <span className="bar-dot" style={{ background: c.fg }} />
            <span className="bar-label">{STATUS_LABELS[s] || s}</span>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${(count / max) * 100}%`, background: c.fg }} />
            </div>
            <span className="bar-count">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

function GlobalTab({ data }) {
  const { t, lang } = useI18n();
  const loc = lang === 'en' ? 'en-US' : 'fr-FR';
  const { user } = useAuth();
  const canSeeAchats = hasModuleAccess(user, 'achats');
  const { canSeeGlobal, myRequests, pendingAction, global } = data;

  return (
    <>
      {canSeeAchats && pendingAction.total > 0 && (
        <section className="card">
          <div className="highlight-card">
            <div>
              <div className="dashboard-section-title" style={{ margin: 0 }}>{t('dash.pendingMyAction')}</div>
              <div className="highlight-value">{pendingAction.total}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {pendingAction.items.filter(i => i.count > 0).map(i => (
                <span key={`${i.role_code}-${i.entity_id}`} className="badge" style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary)' }}>
                  {ROLE_LABEL_KEYS[i.role_code] ? t(ROLE_LABEL_KEYS[i.role_code]) : i.role_code} ({i.entity_code}) : {i.count}
                </span>
              ))}
            </div>
            <Link to="/purchase-requests?pending=true" className="btn btn-primary">{t('dash.viewRequests')}</Link>
          </div>
        </section>
      )}

      {canSeeAchats && (
        <section className="card">
          <h2>{t('dash.myPurchaseRequests')}</h2>
          {myRequests.total === 0 ? (
            <EmptyState
              title={t('dash.noRequestYet')}
              action={<Link to="/purchase-requests/new" className="btn btn-primary btn-sm">{t('dash.createRequest')}</Link>}
            />
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: -6 }}>{t('pr.totalCount', { n: myRequests.total })}</p>
              <StatusBars byStatus={myRequests.byStatus} />
            </>
          )}
        </section>
      )}

      {!canSeeAchats && !canSeeGlobal && (
        <section className="card">
          <p className="empty-row" style={{ margin: 0 }}>{t('dash.noModule')}</p>
        </section>
      )}

      {canSeeGlobal && global && (
        <>
          {global.activity && (
            <>
              <div className="dashboard-section-title" style={{ marginTop: 0 }}>{t('dash.activity7d')}</div>
              <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                <TrendTile to="/purchase-requests" label={t('dash.newRequests')} trend={global.activity.newRequests} color="var(--color-primary)" />
                <TrendTile to="/purchase-requests" label={t('dash.ordersGenerated')} trend={global.activity.ordersGenerated} color="var(--status-green-fg)" />
              </div>
            </>
          )}

          <div className="dashboard-section-title">{t('nav.referentials')}</div>
          <div className="kpi-grid">
            {REFERENTIAL_KPIS.map(k => (
              <Link key={k.key} to={k.to} className="card kpi-card">
                <div className="kpi-value">{global.counts[k.key]}</div>
                <div className="kpi-label">{t(k.labelKey)}</div>
              </Link>
            ))}
          </div>

          <div className="dashboard-columns">
            <section className="card">
              <h2>{t('dash.prByStatus')}</h2>
              <StatusBars byStatus={global.prByStatus} />
            </section>

            <section className="card">
              <h2>{t('dash.byEntity')}</h2>
              {global.prByEntity.map(e => {
                const max = Math.max(1, ...global.prByEntity.map(x => x.count));
                return (
                  <div key={e.entity_code} className="bar-row">
                    <span className="bar-label">{e.entity_code}</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${(e.count / max) * 100}%`, background: 'var(--color-primary)' }} />
                    </div>
                    <span className="bar-count">{e.count}</span>
                  </div>
                );
              })}

              {global.montantParDevise.length > 0 && (
                <>
                  <div className="dashboard-section-title">{t('dash.poAmount')}</div>
                  {global.montantParDevise.map(m => (
                    <p key={m.devise} style={{ margin: '4px 0' }}>
                      <strong>{m.total.toLocaleString(loc)}</strong> {m.devise}
                    </p>
                  ))}
                </>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

function AchatsKpiTab({ data, bus = [], achatsBu = '', setAchatsBu }) {
  const { t, lang } = useI18n();
  const loc = lang === 'en' ? 'en-US' : 'fr-FR';
  const statusEntries = !data ? [] : STATUS_ORDER
    .filter(s => data.prByStatus[s])
    .map(s => ({ label: STATUS_LABELS[s] || s, count: data.prByStatus[s], code: s }));

  const filterBar = bus.length > 0 && (
    <div className="form-inline" style={{ marginBottom: 12 }}>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
        {t('dash.filterBu')}
        <select value={achatsBu} onChange={e => setAchatsBu(e.target.value)}>
          <option value="">{t('cockpit.allBu')}</option>
          {bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
        </select>
      </label>
    </div>
  );

  if (!data) return <>{filterBar}<p>{t('prd.loading')}</p></>;

  return (
    <>
      {filterBar}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-value">{data.tauxRefus.taux != null ? `${Math.round(data.tauxRefus.taux * 100)}%` : '—'}</div>
          <div className="kpi-label">{t('dash.rateRefused')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.delaiMoyenJours != null ? data.delaiMoyenJours.toFixed(1) : '—'}</div>
          <div className="kpi-label">{t('dash.avgDaysToPo')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.tauxRefus.totalSoumises}</div>
          <div className="kpi-label">{t('dash.totalSubmitted')}</div>
        </div>
        {data.reception && (
          <div className="card kpi-card">
            <div className="kpi-value">{data.reception.taux != null ? `${Math.round(data.reception.taux * 100)}%` : '—'}</div>
            <div className="kpi-label">{t('dash.receptionRate')} ({data.reception.receptionnees}/{data.reception.bcGeneres})</div>
          </div>
        )}
      </div>

      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dash.requestsByStatus')}</h2>
          <BarList
            entries={statusEntries}
            colorFor={label => {
              const entry = statusEntries.find(e => e.label === label);
              return (STATUS_COLORS[entry?.code] || STATUS_COLORS.brouillon).fg;
            }}
          />
        </section>

        <section className="card">
          <h2>{t('dash.byEntity')}</h2>
          <BarList entries={data.prByEntity.map(e => ({ label: e.entity_code, count: e.count }))} />

          {data.montantParDevise.length > 0 && (
            <>
              <div className="dashboard-section-title">{t('dash.poAmount')}</div>
              {data.montantParDevise.map(m => (
                <p key={m.devise} style={{ margin: '4px 0' }}>
                  <strong>{m.total.toLocaleString(loc)}</strong> {m.devise}
                </p>
              ))}
            </>
          )}
        </section>

        {data.prByBusinessUnit && (
          <section className="card">
            <h2>{t('dash.byBusinessUnit')}</h2>
            <BarList entries={data.prByBusinessUnit.map(b => ({ label: b.business_unit, count: b.count }))} />
          </section>
        )}
      </div>

      <section className="card">
        <h2>{t('dash.topSuppliers')}</h2>
        {data.topFournisseurs.length === 0 ? <p className="empty-row">{t('dash.noPo')}</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('prd.supplier')}</th><th>{t('prd.amount')}</th><th>{t('prd.currency')}</th></tr></thead>
              <tbody>
                {data.topFournisseurs.map((f, i) => (
                  <tr key={i}>
                    <td>{f.supplier_nom}</td>
                    <td>{f.total.toLocaleString(loc)}</td>
                    <td>{f.devise}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>{t('dash.slaTitle')}</h2>
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: '-4px 0 10px' }}>
          {t('dash.slaDesc')}
        </p>
        {(!data.slaParEtape || data.slaParEtape.length === 0) ? (
          <p className="empty-row">{t('dash.slaEmpty')}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('dash.th.step')}</th><th>{t('dash.th.slaDays')}</th><th>{t('dash.th.avgDelay')}</th><th>{t('dash.th.slaCompliance')}</th><th>{t('dash.th.validations')}</th></tr></thead>
              <tbody>
                {data.slaParEtape.map(s => {
                  const pct = s.tauxRespectSla != null ? Math.round(s.tauxRespectSla * 100) : null;
                  const color = pct == null ? 'var(--color-text-faint)'
                    : pct >= 80 ? 'var(--status-green-fg)' : pct >= 50 ? 'var(--status-amber-fg)' : 'var(--status-red-fg)';
                  return (
                    <tr key={s.code}>
                      <td>{s.nom}</td>
                      <td>{s.sla_jours != null ? s.sla_jours : '—'}</td>
                      <td>{s.delaiMoyenJours != null ? s.delaiMoyenJours.toFixed(1) : '—'}</td>
                      <td style={{ fontWeight: 700, color }}>{pct != null ? `${pct}%` : '—'}</td>
                      <td>{s.n}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function RhKpiTab({ data, genderOpts }) {
  const { t } = useI18n();
  const statutEntries = ['actif', 'inactif', 'sorti']
    .filter(s => data.effectifParStatut[s])
    .map(s => ({ label: t('emp.statut.' + s), count: data.effectifParStatut[s], code: s }));

  return (
    <>
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-value">{data.effectifParStatut.actif || 0}</div>
          <div className="kpi-label">{t('dash.activeEmployees')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.ancienneteMoyenne != null ? data.ancienneteMoyenne.toFixed(1) : '—'}</div>
          <div className="kpi-label">{t('dash.avgTenure')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.effectifParStatut.sorti || 0}</div>
          <div className="kpi-label">{t('cockpit.rh.left')}</div>
        </div>
      </div>

      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dash.activeByBu')}</h2>
          <BarList entries={data.effectifParBusinessUnit.map(e => ({ label: e.business_unit, count: e.count }))} />
        </section>

        <section className="card">
          <h2>{t('dash.activeByEntity')}</h2>
          <BarList entries={data.effectifParEntite.map(e => ({ label: e.entity_code, count: e.count }))} />
        </section>
      </div>

      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dash.byStatus')}</h2>
          <BarList
            entries={statutEntries}
            colorFor={label => {
              const entry = statutEntries.find(e => e.label === label);
              return (STATUT_COLORS_RH[entry?.code] || STATUT_COLORS_RH.actif).fg;
            }}
          />
        </section>

        <section className="card">
          <h2>{t('dash.activeByContract')}</h2>
          <BarList entries={objectToEntries(data.effectifParContrat)} colorFor={() => CONTRAT_COLOR} />
        </section>
      </div>

      {data.anniversairesProchains && <BirthdaysSection list={data.anniversairesProchains} />}

      {data.repartitionSexe && <GenderSection data={data} opts={genderOpts} />}
    </>
  );
}

// Anniversaires à venir dans les 14 prochains jours (demande RH).
function BirthdaysSection({ list }) {
  const { t, lang } = useI18n();
  const loc = lang === 'en' ? 'en-US' : 'fr-FR';
  const dayLabel = (jours) => {
    if (jours === 0) return t('dash.birthdayToday');
    if (jours === 1) return t('dash.birthdayTomorrow');
    return t('dash.birthdayInDays').replace('{n}', jours);
  };
  return (
    <section className="card" style={{ marginTop: 4 }}>
      <h2>🎂 {t('dash.upcomingBirthdays')}</h2>
      {!list.length ? (
        <p style={{ color: 'var(--color-text-muted)', margin: 0 }}>{t('dash.noBirthdays')}</p>
      ) : (
        <div className="table-wrap">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>{t('dash.birthdayEmployee')}</th>
                <th>{t('dash.birthdayDate')}</th>
                <th style={{ textAlign: 'center' }}>{t('dash.birthdayAge')}</th>
                <th>{t('emp.th.entity')}</th>
                <th>{t('stockreleve.bu')}</th>
                <th>{t('dash.birthdayWhen')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((b, i) => {
                const d = new Date(b.prochain);
                return (
                  <tr key={i}>
                    <td>{b.prenom} {b.nom}</td>
                    <td>{d.toLocaleDateString(loc, { day: '2-digit', month: 'long' })}</td>
                    <td style={{ textAlign: 'center' }}>{b.age}</td>
                    <td>{b.entity_code}</td>
                    <td>{b.business_unit}</td>
                    <td style={{ fontWeight: b.jours <= 1 ? 600 : 400 }}>{dayLabel(b.jours)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Mixité H/F (demande RH) : synthèse globale + répartition par entité et par business unit.
// Population paramétrable via deux cases (inactifs / stagiaires), décochées par défaut.
function GenderSection({ data, opts }) {
  const { t } = useI18n();
  const H_COLOR = '#2563eb';
  const F_COLOR = '#db2777';
  const { H = 0, F = 0, inconnu = 0 } = data.repartitionSexe || {};
  const connus = H + F;
  const pct = (n) => (connus ? Math.round((n / connus) * 100) : 0);

  const Row = ({ label, h, f, inc, total }) => {
    const c = h + f;
    return (
      <tr>
        <td>{label}</td>
        <td style={{ textAlign: 'right' }}>{h}</td>
        <td style={{ textAlign: 'right' }}>{f}</td>
        <td style={{ textAlign: 'right', color: 'var(--color-text-muted)' }}>{inc}</td>
        <td style={{ textAlign: 'right', fontWeight: 600 }}>{total}</td>
        <td style={{ textAlign: 'right' }}>{c ? `${Math.round((f / c) * 100)} %` : '—'}</td>
      </tr>
    );
  };

  const Table = ({ title, rows, labelKey }) => (
    <section className="card">
      <h2>{title}</h2>
      <div className="table-wrap">
        <table className="table table-sm">
          <thead>
            <tr>
              <th>{labelKey}</th>
              <th style={{ textAlign: 'right' }}>{t('emp.sex.H')}</th>
              <th style={{ textAlign: 'right' }}>{t('emp.sex.F')}</th>
              <th style={{ textAlign: 'right' }}>{t('dash.genderUnknown')}</th>
              <th style={{ textAlign: 'right' }}>{t('dash.total')}</th>
              <th style={{ textAlign: 'right' }}>{t('dash.pctWomen')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => <Row key={i} label={r.label} h={r.h} f={r.f} inc={r.inconnu} total={r.total} />)}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <>
      <section className="card" style={{ marginTop: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>{t('dash.genderSplit')}</h2>
          {opts && (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={opts.inclureInactifs} onChange={e => opts.setInclureInactifs(e.target.checked)} />
                {t('dash.genderInclInactive')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={opts.inclureStagiaires} onChange={e => opts.setInclureStagiaires(e.target.checked)} />
                {t('dash.genderInclInterns')}
              </label>
            </div>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '4px 0 12px' }}>{t('dash.genderScope')}</p>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <div><span style={{ fontSize: 28, fontWeight: 700, color: H_COLOR }}>{H}</span>
            <span style={{ color: 'var(--color-text-muted)', marginLeft: 6 }}>{t('emp.sex.H')} · {pct(H)} %</span></div>
          <div><span style={{ fontSize: 28, fontWeight: 700, color: F_COLOR }}>{F}</span>
            <span style={{ color: 'var(--color-text-muted)', marginLeft: 6 }}>{t('emp.sex.F')} · {pct(F)} %</span></div>
          {inconnu > 0 && <div><span style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-text-muted)' }}>{inconnu}</span>
            <span style={{ color: 'var(--color-text-muted)', marginLeft: 6 }}>{t('dash.genderUnknown')}</span></div>}
        </div>
        <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: 'var(--color-border, #e5e7eb)' }}>
          <div style={{ width: `${pct(H)}%`, background: H_COLOR }} title={`${t('emp.sex.H')} ${pct(H)} %`} />
          <div style={{ width: `${pct(F)}%`, background: F_COLOR }} title={`${t('emp.sex.F')} ${pct(F)} %`} />
        </div>
        {inconnu > 0 && <p style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 8, marginBottom: 0 }}>{t('dash.genderUnknownHint')}</p>}
      </section>

      <div className="dashboard-columns">
        <Table title={t('dash.genderByEntity')} rows={(data.sexeParEntite || []).map(r => ({ label: r.entity_code, h: r.h, f: r.f, inconnu: r.inconnu, total: r.total }))} labelKey={t('dash.activeByEntity')} />
        <Table title={t('dash.genderByBu')} rows={(data.sexeParBu || []).map(r => ({ label: r.business_unit, h: r.h, f: r.f, inconnu: r.inconnu, total: r.total }))} labelKey={t('stockreleve.bu')} />
      </div>
    </>
  );
}

function StockKpiTab({ data }) {
  const { t, lang } = useI18n();
  const loc = lang === 'en' ? 'en-US' : 'fr-FR';
  return (
    <>
      <p style={{ marginBottom: 16 }}>
        <Link to="/stock/tableau-bord">{t('dash.stockDetailLink')}</Link>
      </p>
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-value">{Math.round(data.stockGlobal).toLocaleString(loc)}</div>
          <div className="kpi-label">{t('dash.stockGlobal')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.produitsSuivis}</div>
          <div className="kpi-label">{t('dash.productsTracked')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.rupture.length > 0 ? 'var(--color-danger-soft)' : undefined }}>
          <div className="kpi-value">{data.rupture.length}</div>
          <div className="kpi-label">{t('dash.productsRupture')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.seuilBas.length > 0 ? 'var(--color-warning-bg)' : undefined }}>
          <div className="kpi-value">{data.seuilBas.length}</div>
          <div className="kpi-label">{t('dash.productsBelowThreshold')}</div>
        </div>
      </div>

      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dash.stockByBu')}</h2>
          <BarList entries={data.stockParBu.map(e => ({ label: e.business_unit, count: Math.round(e.total) }))} />
        </section>

        <section className="card">
          <h2>{t('dash.ruptureProducts')}</h2>
          {data.rupture.length === 0 ? <p className="empty-row">{t('dash.noRupture')}</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>{t('dash.th.product')}</th><th>{t('dash.th.bu')}</th><th>{t('dash.th.date')}</th></tr></thead>
                <tbody>
                  {data.rupture.map(r => (
                    <tr key={r.product_id}>
                      <td>{r.designation}{r.code ? ` (${r.code})` : ''}</td>
                      <td>{r.business_unit}</td>
                      <td>{new Date(r.date_stock).toLocaleDateString(loc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2>{t('dash.productsBelowThreshold')}</h2>
        {data.seuilBas.length === 0 ? <p className="empty-row">{t('dash.noBelowThreshold')}</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('dash.th.product')}</th><th>{t('dash.th.bu')}</th><th>{t('dash.th.quantity')}</th><th>{t('dash.th.threshold')}</th><th>{t('dash.th.date')}</th></tr></thead>
              <tbody>
                {data.seuilBas.map(r => (
                  <tr key={r.product_id}>
                    <td>{r.designation}{r.code ? ` (${r.code})` : ''}</td>
                    <td>{r.business_unit}</td>
                    <td>{Number(r.quantite).toLocaleString(loc)}</td>
                    <td>{Number(r.seuil_alerte_stock).toLocaleString(loc)}</td>
                    <td>{new Date(r.date_stock).toLocaleDateString(loc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

const LOT_STATUT_COLORS = {
  libere: 'var(--status-green-fg)',
  bloque: 'var(--status-red-fg)',
  rebut: 'var(--status-neutral-fg)',
  derogation: 'var(--status-amber-fg)',
  en_attente: 'var(--color-text-muted)',
};

function QhseKpiTab({ data }) {
  const { t, lang } = useI18n();
  const loc = lang === 'en' ? 'en-US' : 'fr-FR';
  const tauxConf = data.analyses_mois > 0
    ? `${Math.round((data.analyses_conformes / data.analyses_mois) * 100)}%`
    : '—';
  const lotLabel = s => t(`dash.qhse.lot.${s}`) === `dash.qhse.lot.${s}` ? s : t(`dash.qhse.lot.${s}`);

  return (
    <>
      <p style={{ marginBottom: 16 }}>
        <Link to="/qhse/tableau-de-bord">{t('dash.tab.qhse')} →</Link>
      </p>
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-value">{data.analyses_mois}</div>
          <div className="kpi-label">{t('cockpit.qhse.analysesMois')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{tauxConf}</div>
          <div className="kpi-label">{t('cockpit.qhse.tauxConf')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.analyses_nc > 0 ? 'var(--color-warning-bg)' : undefined }}>
          <div className="kpi-value">{data.analyses_nc}</div>
          <div className="kpi-label">{t('dash.qhse.analysesNc')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.nc_ouvertes > 0 ? 'var(--color-warning-bg)' : undefined }}>
          <div className="kpi-value">{data.nc_ouvertes}</div>
          <div className="kpi-label">{t('cockpit.qhse.ncOuvertes')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.lots_bloques > 0 ? 'var(--color-danger-soft)' : undefined }}>
          <div className="kpi-value">{data.lots_bloques}</div>
          <div className="kpi-label">{t('cockpit.qhse.lotsBloques')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.reclamations_ouvertes}</div>
          <div className="kpi-label">{t('cockpit.qhse.reclamations')}</div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-value">{data.reclamations_fourn_ouvertes}</div>
          <div className="kpi-label">{t('cockpit.qhse.reclamationsFourn')}</div>
        </div>
        <div className="card kpi-card" style={{ background: data.actions_retard > 0 ? 'var(--color-warning-bg)' : undefined }}>
          <div className="kpi-value">{data.actions_retard}</div>
          <div className="kpi-label">{t('cockpit.qhse.actionsRetard')}</div>
        </div>
      </div>

      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dash.qhse.lotsTitle')}</h2>
          <BarList
            entries={data.lotsParStatut.map(e => ({ label: lotLabel(e.label), count: e.count, code: e.label }))}
            colorFor={label => {
              const e = data.lotsParStatut.find(x => lotLabel(x.label) === label);
              return LOT_STATUT_COLORS[e?.label] || 'var(--color-primary)';
            }}
          />
        </section>

        <section className="card">
          <h2>{t('dash.qhse.ncGraviteTitle')}</h2>
          <BarList entries={data.ncParGravite.map(e => ({ label: e.label, count: e.count }))} />
        </section>
      </div>

      <section className="card">
        <h2>{t('dash.qhse.ncListTitle')}</h2>
        {data.ncOuvertesListe.length === 0 ? <p className="empty-row">{t('dash.qhse.noNc')}</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('dash.qhse.th.nc')}</th><th>{t('dash.qhse.th.desc')}</th><th>{t('dash.qhse.th.statut')}</th><th>{t('dash.th.date')}</th></tr></thead>
              <tbody>
                {data.ncOuvertesListe.map((n, i) => (
                  <tr key={i}>
                    <td>{n.numero || '—'}</td>
                    <td>{n.description || '—'}</td>
                    <td>{n.statut}</td>
                    <td>{n.created_at ? new Date(n.created_at).toLocaleDateString(loc) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>{t('dash.qhse.actionsTitle')}</h2>
        {data.actionsRetardListe.length === 0 ? <p className="empty-row">{t('dash.qhse.noAction')}</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('dash.qhse.th.nc')}</th><th>{t('dash.qhse.th.desc')}</th><th>{t('dash.qhse.th.resp')}</th><th>{t('dash.qhse.th.echeance')}</th></tr></thead>
              <tbody>
                {data.actionsRetardListe.map((a, i) => (
                  <tr key={i}>
                    <td>{a.numero || '—'}</td>
                    <td>{a.description || '—'}</td>
                    <td>{a.responsable || '—'}</td>
                    <td style={{ color: 'var(--status-red-fg)', fontWeight: 600 }}>{a.echeance ? new Date(a.echeance).toLocaleDateString(loc) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function Dashboard() {
  const { t } = useI18n();
  const { user } = useAuth();
  const fete = useFete();
  const allowedTabs = DOMAIN_TABS.filter(tb => tb.key === 'global' || hasSubModuleLevel(user, tb.subModule));

  const [tab, setTab] = useState('global');
  const [data, setData] = useState(null);
  const [achats, setAchats] = useState(null);
  const [rh, setRh] = useState(null);
  const [stock, setStock] = useState(null);
  const [qhse, setQhse] = useState(null);
  const [bus, setBus] = useState([]);          // BU visibles (filtre KPI achats)
  const [achatsBu, setAchatsBu] = useState(''); // BU sélectionnée pour les KPI achats
  const [rhInclureInactifs, setRhInclureInactifs] = useState(false);   // mixité H/F : inclure les inactifs
  const [rhInclureStagiaires, setRhInclureStagiaires] = useState(false); // mixité H/F : inclure les stagiaires
  const canAchats = allowedTabs.some(tb => tb.key === 'achats');
  const canRh = allowedTabs.some(tb => tb.key === 'rh');

  useEffect(() => {
    client.get('/dashboard').then(res => setData(res.data));
    if (allowedTabs.some(tb => tb.key === 'stock')) client.get('/kpi/stock').then(res => setStock(res.data));
    if (allowedTabs.some(tb => tb.key === 'qhse')) client.get('/kpi/qhse').then(res => setQhse(res.data));
    if (canAchats) client.get('/business-units/mine').then(res => setBus(res.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // KPI RH : rechargés quand on (dé)coche inactifs / stagiaires — n'affecte que la mixité H/F.
  useEffect(() => {
    if (!canRh) return;
    const params = {};
    if (rhInclureInactifs) params.inclureInactifs = 1;
    if (rhInclureStagiaires) params.inclureStagiaires = 1;
    client.get('/kpi/rh', { params }).then(res => setRh(res.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rhInclureInactifs, rhInclureStagiaires]);

  // KPI achats : rechargés à chaque changement de filtre BU.
  useEffect(() => {
    if (!canAchats) return;
    setAchats(null);
    client.get('/kpi/achats', { params: achatsBu ? { business_unit_id: achatsBu } : {} }).then(res => setAchats(res.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [achatsBu]);

  if (!data) return <Loading />;

  return (
    <div>
      <h1 className="page-title" style={{ marginBottom: 4 }}>{t(greetingKey())} {user?.prenom}</h1>
      <p className="page-subtitle" style={{ marginBottom: 20 }}>{t('dash.subtitle')}</p>

      {fete.active && fete.message && (
        <div className="fete-greeting" role="status">
          <span className="fete-greeting-emoji" aria-hidden="true">🎉</span>
          <span>
            <strong>{fete.message}</strong>
            <span className="fete-greeting-sub">{t('dash.fete.subtitle')}</span>
          </span>
        </div>
      )}

      <nav className="subnav">
        {allowedTabs.map(tb => (
          <a key={tb.key} className={tab === tb.key ? 'active' : undefined} onClick={() => setTab(tb.key)} style={{ cursor: 'pointer' }}>{t(tb.labelKey)}</a>
        ))}
      </nav>

      {tab === 'global' && <GlobalTab data={data} />}
      {tab === 'achats' && <AchatsKpiTab data={achats} bus={bus} achatsBu={achatsBu} setAchatsBu={setAchatsBu} />}
      {tab === 'rh' && (rh ? (
        <RhKpiTab
          data={rh}
          genderOpts={{
            inclureInactifs: rhInclureInactifs, setInclureInactifs: setRhInclureInactifs,
            inclureStagiaires: rhInclureStagiaires, setInclureStagiaires: setRhInclureStagiaires,
          }}
        />
      ) : <p>{t('prd.loading')}</p>)}
      {tab === 'stock' && (stock ? <StockKpiTab data={stock} /> : <p>{t('prd.loading')}</p>)}
      {tab === 'qhse' && (qhse ? <QhseKpiTab data={qhse} /> : <p>{t('prd.loading')}</p>)}
    </div>
  );
}
