const prRepo = require('../purchase-requests/purchase-requests.repository');
const poRepo = require('./purchase-orders.repository');
const pdf = require('../../utils/pdf');
const branding = require('../referentials/entity-branding.service');
const settings = require('../settings/settings.service');

// Génère le PDF d'un bon de commande à partir de l'enregistrement enrichi `po`
// (poRepo.getById : supplier_nom, entity_nom/code, business_unit_nom, purchase_request_numero…).
// Partagé par l'aperçu/envoi (routes) ET par la notification e-mail au service achat en fin de
// circuit (purchase-requests.service) — une seule source de vérité pour le rendu du BC.
async function buildPoPdf(po) {
  const lines = await prRepo.getLines(po.purchase_request_id);
  const images = await branding.getEntityImages(po.entity_id);
  const fees = await poRepo.getFees(po.id);
  return pdf.generatePurchaseOrderPdf({
    purchaseOrder: { ...po, fees },
    purchaseRequest: { numero: po.purchase_request_numero },
    lines,
    entityNom: po.entity_nom,
    entityCode: po.entity_code,
    businessUnitNom: po.business_unit_nom,
    supplierNom: po.supplier_nom,
    logoBuffer: images.logo,
    signatureBuffer: images.signature,
    stampBuffer: images.stamp,
    decimals: await settings.getIntValue('achats_decimales', 4),
  });
}

module.exports = { buildPoPdf };
