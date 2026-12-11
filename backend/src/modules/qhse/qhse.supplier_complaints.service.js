// Module QHSE — Volet Qualité : réclamations FOURNISSEUR (matière première / emballage). Symétrique
// des réclamations clients, mais rattachée au référentiel `suppliers`. Enregistrement → investigation
// → réponse du fournisseur → actions → clôture (verrou). Envoi possible au fournisseur par e-mail
// (manuel, tracé). Lien facultatif vers une NC. Voir migration 160.
const { all, one, run } = require('../../db');
const { sendMail, renderMailTemplate } = require('../../utils/mailer');
const { generateSupplierComplaintPdf } = require('./qhse.pdf');
const branding = require('../referentials/entity-branding.service');

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const STATUTS = ['ouverte', 'investigation', 'reponse', 'cloturee'];
const CATEGORIES = ['matiere_premiere', 'emballage', 'autre'];
const CATEGORIE_LABEL = { matiere_premiere: 'Matière première', emballage: 'Emballage', autre: 'Autre' };
const normCategorie = v => (CATEGORIES.includes(v) ? v : null);
const dfr = (v) => {
  if (!v) return '—';
  const iso = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : String(v);
};

async function listComplaints() {
  return all(
    `SELECT c.*, s.nom AS supplier_nom, s.contact_email, sv.libelle AS severity_libelle,
            p.designation AS product_nom, bu.nom AS bu_nom, ent.code AS entite_code,
            (SELECT COUNT(*)::int FROM qhse_supplier_complaint_actions a WHERE a.complaint_id = c.id) AS nb_actions,
            (SELECT COUNT(*)::int FROM qhse_supplier_complaint_actions a WHERE a.complaint_id = c.id AND a.statut <> 'faite') AS nb_actions_ouvertes
       FROM qhse_supplier_complaints c
       LEFT JOIN suppliers s ON s.id = c.supplier_id
       LEFT JOIN qhse_nc_severities sv ON sv.id = c.severity_id
       LEFT JOIN products p ON p.id = c.product_id
       LEFT JOIN business_units bu ON bu.id = c.business_unit_id
       LEFT JOIN entities ent ON ent.id = c.entity_id
      ORDER BY c.date_reclamation DESC NULLS LAST, c.id DESC`
  );
}

async function createComplaint(user, b) {
  if (!b.supplier_id) throw httpError(400, 'Fournisseur requis.');
  const c = await one(
    `INSERT INTO qhse_supplier_complaints
       (date_reclamation, supplier_id, categorie, canal, type_reclamation, severity_id, business_unit_id, entity_id,
        product_id, numero_lot, quantite_concernee, description, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [b.date_reclamation || null, Number(b.supplier_id), normCategorie(b.categorie), b.canal || null,
      b.type_reclamation || null, b.severity_id || null, b.business_unit_id || null, b.entity_id || null,
      b.product_id || null, b.numero_lot || null, b.quantite_concernee || null, b.description || null, user.id]
  );
  const numero = 'RECF-' + String(c.id).padStart(5, '0');
  await run('UPDATE qhse_supplier_complaints SET numero = $1 WHERE id = $2', [numero, c.id]);
  return { ...c, numero };
}

async function getComplaintDetail(id) {
  const c = await one(
    `SELECT c.*, s.nom AS supplier_nom, s.contact_email, s.contact_nom, sv.libelle AS severity_libelle,
            p.designation AS product_nom, bu.nom AS bu_nom, ent.code AS entite_code, n.numero AS nc_numero,
            TRIM(COALESCE(u.prenom, '') || ' ' || COALESCE(u.nom, '')) AS email_envoye_par_nom
       FROM qhse_supplier_complaints c
       LEFT JOIN suppliers s ON s.id = c.supplier_id
       LEFT JOIN qhse_nc_severities sv ON sv.id = c.severity_id
       LEFT JOIN products p ON p.id = c.product_id
       LEFT JOIN business_units bu ON bu.id = c.business_unit_id
       LEFT JOIN entities ent ON ent.id = c.entity_id
       LEFT JOIN qhse_nonconformities n ON n.id = c.nc_id
       LEFT JOIN users u ON u.id = c.email_envoye_par
      WHERE c.id = $1`, [id]);
  if (!c) return null;
  const actions = await all('SELECT * FROM qhse_supplier_complaint_actions WHERE complaint_id = $1 ORDER BY ordre, id', [id]);
  return { ...c, actions };
}

async function updateComplaint(user, id, b) {
  const c = await one('SELECT statut FROM qhse_supplier_complaints WHERE id = $1', [id]);
  if (!c) throw httpError(404, 'Réclamation introuvable.');
  if (c.statut === 'cloturee') throw httpError(409, 'Réclamation clôturée : non modifiable.');
  if (b.supplier_id === '' || b.supplier_id === null) throw httpError(400, 'Fournisseur requis.');
  const statut = b.statut && STATUTS.includes(b.statut) && b.statut !== 'cloturee' ? b.statut : c.statut;
  await run(
    `UPDATE qhse_supplier_complaints SET
       date_reclamation = $1, supplier_id = $2, categorie = $3, canal = $4, type_reclamation = $5, severity_id = $6,
       business_unit_id = $7, entity_id = $8, product_id = $9, numero_lot = $10, quantite_concernee = $11,
       description = $12, investigation = $13, reponse_fournisseur = $14, nc_id = $15, statut = $16, updated_at = now()
     WHERE id = $17`,
    [b.date_reclamation || null, b.supplier_id ? Number(b.supplier_id) : null, normCategorie(b.categorie), b.canal || null,
      b.type_reclamation || null, b.severity_id || null, b.business_unit_id || null, b.entity_id || null,
      b.product_id || null, b.numero_lot || null, b.quantite_concernee || null, b.description || null,
      b.investigation || null, b.reponse_fournisseur || null, b.nc_id || null, statut, id]
  );
  return getComplaintDetail(id);
}

async function saveActions(user, id, rows) {
  const c = await one('SELECT statut FROM qhse_supplier_complaints WHERE id = $1', [id]);
  if (!c) throw httpError(404, 'Réclamation introuvable.');
  if (c.statut === 'cloturee') throw httpError(409, 'Réclamation clôturée : non modifiable.');
  await run('DELETE FROM qhse_supplier_complaint_actions WHERE complaint_id = $1', [id]);
  let i = 0;
  for (const a of rows || []) {
    await run(
      `INSERT INTO qhse_supplier_complaint_actions (complaint_id, type_action, description, responsable, echeance, statut, date_realisation, ordre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, a.type_action || null, a.description || null, a.responsable || null, a.echeance || null,
        a.statut || 'a_faire', a.date_realisation || null, i++]
    );
  }
  return getComplaintDetail(id);
}

async function closeComplaint(user, id) {
  const c = await one('SELECT statut FROM qhse_supplier_complaints WHERE id = $1', [id]);
  if (!c) throw httpError(404, 'Réclamation introuvable.');
  if (c.statut === 'cloturee') throw httpError(409, 'Réclamation déjà clôturée.');
  await run(`UPDATE qhse_supplier_complaints SET statut = 'cloturee', closed_by = $1, closed_at = now(), updated_at = now() WHERE id = $2`, [user.id, id]);
  return getComplaintDetail(id);
}

// Envoi de la réclamation au fournisseur par e-mail (corps HTML + fiche PDF jointe). Déclenché
// manuellement depuis l'écran détail ; on trace destinataire / date / auteur. L'adresse vient du
// référentiel fournisseur (suppliers.contact_email) : absente → erreur explicite renvoyant au référentiel.
async function sendToSupplier(user, id, extra = {}) {
  const c = await getComplaintDetail(id);
  if (!c) throw httpError(404, 'Réclamation introuvable.');
  const to = (c.contact_email || '').trim();
  if (!to) throw httpError(400, "Le fournisseur n'a pas d'adresse e-mail. Renseignez-la dans le référentiel Fournisseurs.");

  const row = (label, value) => `<tr><td style="padding:4px 10px 4px 0; color:#6b7280;">${label}</td><td style="padding:4px 0; font-weight:600;">${value || '—'}</td></tr>`;
  const message = (extra.message && String(extra.message).trim()) ? `<p>${String(extra.message).trim().replace(/\n/g, '<br>')}</p>` : '';
  const bodyHtml = `
    <p>Bonjour${c.contact_nom ? ' ' + c.contact_nom : ''},</p>
    <p>Nous vous adressons une réclamation qualité concernant un produit / une fourniture livré(e) par vos soins. Vous en trouverez le détail ci-dessous et la fiche complète en pièce jointe.</p>
    ${message}
    <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px; margin:12px 0;">
      ${row('N° réclamation', c.numero)}
      ${row('Date', dfr(c.date_reclamation))}
      ${row('Catégorie', CATEGORIE_LABEL[c.categorie] || '—')}
      ${row('Produit / article', c.product_nom)}
      ${row('N° de lot', c.numero_lot)}
      ${row('Quantité concernée', c.quantite_concernee)}
      ${row('Type de réclamation', c.type_reclamation)}
    </table>
    <p style="color:#6b7280;">Description :</p>
    <p>${(c.description || '—').replace(/\n/g, '<br>')}</p>
    <p>Nous vous remercions de bien vouloir nous retourner votre analyse ainsi que les actions correctives envisagées dans les meilleurs délais.</p>
    <p>Cordialement,<br>Service Qualité — Groupe CCG</p>`;
  const html = renderMailTemplate({ title: `Réclamation fournisseur ${c.numero || ''}`.trim(), bodyHtml });

  let logoBuffer = null;
  if (c.entity_id) { try { logoBuffer = (await branding.getEntityImages(c.entity_id)).logo || null; } catch { /* logo CCG par défaut */ } }
  const pdf = await generateSupplierComplaintPdf({ c, actions: c.actions, logoBuffer });
  await sendMail({
    to,
    subject: `Réclamation qualité ${c.numero || ''} — Groupe CCG`.trim(),
    html,
    text: `Réclamation ${c.numero || ''} concernant ${c.supplier_nom || 'votre fourniture'}. Détail en pièce jointe.`,
    attachments: [{ filename: `reclamation-${c.numero || id}.pdf`, content: pdf, contentType: 'application/pdf' }],
  });

  await run('UPDATE qhse_supplier_complaints SET email_to = $1, email_envoye_at = now(), email_envoye_par = $2, updated_at = now() WHERE id = $3', [to, user.id, id]);
  return getComplaintDetail(id);
}

// Suppression en cascade : les actions (qhse_supplier_complaint_actions) partent via ON DELETE CASCADE.
async function deleteComplaint(id) { await run('DELETE FROM qhse_supplier_complaints WHERE id = $1', [id]); return { ok: true }; }

module.exports = { listComplaints, createComplaint, getComplaintDetail, updateComplaint, saveActions, closeComplaint, sendToSupplier, deleteComplaint };
