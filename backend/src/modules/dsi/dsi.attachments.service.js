// Pièces jointes des tickets DSI (requêtes). Stockage identique aux autres pièces jointes de l'app :
// clé Azure Blob si configuré (src/storage/blob.js), sinon BYTEA (dev local). Les contrôles d'accès
// sont faits par les routes appelantes (DSI : sous-module dsi.tickets ; self-service : propriétaire
// du ticket) — ce service reste volontairement « léger ». Les opérations de lecture/suppression
// exigent le couple (attachmentId, ticketId) pour empêcher tout accès à la pièce jointe d'un autre
// ticket (anti-IDOR) : la route a déjà vérifié l'accès AU ticket.
const { all, one, run } = require('../../db');
const blob = require('../../storage/blob');
const audit = require('../audit/audit.service');
const { httpError } = require('../../utils/httpError');

async function list(ticketId) {
  return all(
    `SELECT a.id, a.filename, a.mimetype, a.taille, a.uploaded_by, a.uploaded_at,
            TRIM(CONCAT(u.prenom,' ',u.nom)) AS uploaded_by_nom
       FROM dsi_ticket_attachments a
       LEFT JOIN users u ON u.id = a.uploaded_by
      WHERE a.ticket_id = $1
      ORDER BY a.uploaded_at, a.id`,
    [ticketId]
  );
}

async function upload(ticketId, file, userId) {
  if (!file) throw httpError(400, 'Aucun fichier fourni.');
  const key = await blob.putBuffer(file.buffer, file.mimetype, 'dsi-tickets');
  const content = key ? null : file.buffer; // Blob si configuré, sinon BYTEA (dev local)
  const row = await one(
    `INSERT INTO dsi_ticket_attachments (ticket_id, filename, mimetype, content, content_key, taille, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING id, filename, mimetype, taille, uploaded_by, uploaded_at`,
    [ticketId, file.originalname, file.mimetype, content, key, file.size, userId]
  );
  await audit.logAction({ tableName: 'dsi_ticket_attachments', recordId: row.id, action: 'dsi_ticket_attachment_upload', userId, details: { ticketId, filename: file.originalname } });
  return row;
}

// Récupère le binaire d'une pièce jointe donnée D'UN ticket donné (anti-IDOR). Charge le blob si
// la ligne pointe une clé (prod), sinon sert le BYTEA historique.
async function getForDownload(attId, ticketId) {
  const a = await one('SELECT * FROM dsi_ticket_attachments WHERE id = $1 AND ticket_id = $2', [attId, ticketId]);
  if (!a) throw httpError(404, 'Pièce jointe introuvable.');
  if (a.content_key) a.content = await blob.getBuffer(a.content_key);
  return a;
}

async function remove(attId, ticketId, userId) {
  const a = await one('SELECT id, content_key FROM dsi_ticket_attachments WHERE id = $1 AND ticket_id = $2', [attId, ticketId]);
  if (!a) throw httpError(404, 'Pièce jointe introuvable.');
  if (a.content_key) await blob.del(a.content_key);
  await run('DELETE FROM dsi_ticket_attachments WHERE id = $1', [attId]);
  await audit.logAction({ tableName: 'dsi_ticket_attachments', recordId: attId, action: 'dsi_ticket_attachment_delete', userId, details: { ticketId } });
  return { ok: true };
}

module.exports = { list, upload, getForDownload, remove };
