const { all } = require('../../db');
const settings = require('../settings/settings.service');
const { sendMail, renderMailTemplate } = require('../../utils/mailer');

// Alertes d'expiration des licences logicielles (Microsoft 365…). Vérification quotidienne
// planifiée + envoi « maintenant » à la demande. Config stockée dans app_settings :
//   dsi_licence_alert_actif     : 'true' | 'false'
//   dsi_licence_alert_jours     : nb de jours avant expiration à couvrir (défaut 30)
//   dsi_licence_alert_emails    : destinataires séparés par virgule/point-virgule
//   dsi_licence_alert_last_sent : garde anti-doublon (une seule alerte par jour)

function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—'; }

async function getConfig() {
  const actif = String(await settings.getValue('dsi_licence_alert_actif', 'false')) === 'true';
  const jours = await settings.getIntValue('dsi_licence_alert_jours', 30);
  const emails = String((await settings.getValue('dsi_licence_alert_emails', '')) || '')
    .split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
  return { actif, jours, emails };
}

async function setConfig({ actif, jours, emails }) {
  if (actif !== undefined) await settings.setValue('dsi_licence_alert_actif', actif ? 'true' : 'false');
  if (jours !== undefined) await settings.setValue('dsi_licence_alert_jours', String(Number(jours) || 30));
  if (emails !== undefined) {
    const list = Array.isArray(emails) ? emails : String(emails || '').split(/[,;\s]+/);
    await settings.setValue('dsi_licence_alert_emails', list.map(s => String(s).trim()).filter(Boolean).join(', '));
  }
  return getConfig();
}

// Licences actives dont l'expiration tombe dans les `jours` prochains (ou déjà passée).
async function dueLicenses(jours) {
  return all(
    `SELECT l.display_name, l.upn, l.date_expiration, t.nom AS type_nom,
            (l.date_expiration - CURRENT_DATE)::int AS jours_restants
       FROM dsi_licenses l LEFT JOIN dsi_license_types t ON t.id = l.license_type_id
      WHERE l.statut = 'actif' AND l.date_expiration IS NOT NULL
        AND l.date_expiration <= CURRENT_DATE + $1::int
      ORDER BY l.date_expiration ASC`,
    [Number(jours) || 30]
  );
}

function buildEmail(rows) {
  const lignes = rows.map(r => {
    const jr = Number(r.jours_restants);
    const etat = jr < 0 ? `<span style="color:#c0392b;font-weight:bold">Expirée (${-jr} j)</span>`
      : jr <= 7 ? `<span style="color:#c0392b">${jr} j</span>`
        : `<span style="color:#b07714">${jr} j</span>`;
    return `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${esc(r.display_name || r.upn)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${esc(r.upn)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${esc(r.type_nom || '—')}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${fmt(r.date_expiration)}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee">${etat}</td>
    </tr>`;
  }).join('');
  const bodyHtml = `
    <p style="margin:0 0 14px">Les licences logicielles suivantes arrivent à expiration (ou sont déjà expirées) :</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
      <tr style="background:#f8fafc;color:#6b7280;font-size:13px;text-align:left">
        <th style="padding:8px 12px">Utilisateur</th><th style="padding:8px 12px">E-mail</th><th style="padding:8px 12px">Licence</th><th style="padding:8px 12px">Expiration</th><th style="padding:8px 12px">Reste</th>
      </tr>
      ${lignes}
    </table>
    <p style="margin:18px 0 0;color:#6b7280;font-size:13px">Pensez à renouveler ces licences dans CCG Flow → DSI → Licences.</p>`;
  const text = 'Licences à renouveler :\n' + rows.map(r => `- ${r.display_name || r.upn} · ${r.upn} · ${r.type_nom || '—'} · expiration ${fmt(r.date_expiration)} (${r.jours_restants} j)`).join('\n');
  return { html: renderMailTemplate({ title: 'Licences à renouveler', bodyHtml }), text };
}

// Envoi immédiat à des destinataires donnés (bouton « Envoyer maintenant »). Renvoie le nb d'items.
async function sendDigestTo(emails, jours) {
  const rows = await dueLicenses(jours);
  if (rows.length === 0) return { count: 0, sent: false };
  const { html, text } = buildEmail(rows);
  await sendMail({ to: emails.join(','), subject: `CCG Flow — ${rows.length} licence(s) à renouveler`, html, text });
  return { count: rows.length, sent: true };
}

// Passage quotidien : respecte l'activation et n'envoie qu'une fois par jour (garde last_sent).
async function runDaily(force = false) {
  const { actif, jours, emails } = await getConfig();
  if (!actif || emails.length === 0) return;
  if (!force) {
    const today = new Date().toISOString().slice(0, 10);
    const last = await settings.getValue('dsi_licence_alert_last_sent', '');
    if (last === today) return;
    await settings.setValue('dsi_licence_alert_last_sent', today);
  }
  try { await sendDigestTo(emails, jours); } catch (e) { console.error('Alerte licences : échec envoi —', e.message); }
}

let started = false;
function startLicenceAlerts() {
  if (started) return; started = true;
  setTimeout(() => {
    runDaily().catch(() => {});
    setInterval(() => runDaily().catch(() => {}), 24 * 60 * 60 * 1000);
  }, 60 * 1000);
}

module.exports = { startLicenceAlerts, runDaily, sendDigestTo, getConfig, setConfig, dueLicenses };
