-- Pièces jointes des tickets DSI (requêtes : incidents / demandes).
-- Permet de joindre des fichiers relatifs à une requête (capture d'écran, document, log…).
-- Même modèle de stockage que les autres pièces jointes : binaire en BYTEA (dev local) OU clé
-- Azure Blob (prod) via src/storage/blob.js. Suppression en cascade avec le ticket.

CREATE TABLE IF NOT EXISTS dsi_ticket_attachments (
  id          SERIAL PRIMARY KEY,
  ticket_id   INTEGER NOT NULL REFERENCES dsi_tickets(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  mimetype    TEXT,
  content     BYTEA,
  content_key TEXT,
  taille      INTEGER,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dsi_ticket_attachments_ticket ON dsi_ticket_attachments(ticket_id);
