const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const { runMigrations } = require('./db');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();

// Derrière le reverse-proxy d'Azure App Service : nécessaire pour que req.ip / req.protocol
// reflètent le vrai client (rate-limiting fiable, détection HTTPS). On fait confiance au 1er proxy.
app.set('trust proxy', 1);

// En-têtes de sécurité (anti-clickjacking, nosniff, HSTS, referrer...). La CSP est désactivée pour
// l'instant (le SPA n'est pas encore audité pour une CSP stricte) — à activer en report-only ensuite.
const helmet = require('helmet');
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // le SPA charge des ressources tierces (tuiles carto, polices)
  hsts: { maxAge: 31536000, includeSubDomains: true },
}));

// Compression gzip de toutes les réponses (API JSON + build React) — le bundle passe de ~2,1 Mo
// à ~0,6 Mo, déterminant pour les connexions lentes.
const compression = require('compression');
app.use(compression());

// CORS restreint aux origines connues (l'API et le SPA sont même origine en prod ; le cross-origin
// ne sert qu'au dev local). Une origine absente (même origine / outils) reste autorisée ; une
// origine inconnue ne reçoit pas d'en-têtes CORS (le navigateur bloque).
const corsOrigins = [env.appUrl, 'http://localhost:5173'].filter(Boolean);
app.use(cors({
  origin(origin, cb) { cb(null, !origin || corsOrigins.includes(origin)); },
  credentials: false,
}));
app.use(express.json({ limit: '15mb' }));

app.use('/api/auth', require('./modules/auth/auth.routes'));
app.use('/api/access-requests', require('./modules/access-requests/access-requests.routes'));
app.use('/api/public', require('./modules/login-backgrounds/public.routes'));
app.use('/api/login-backgrounds', require('./modules/login-backgrounds/login-backgrounds.routes'));
app.use('/api/users', require('./modules/users/users.routes'));
app.use('/api/access-profiles', require('./modules/access-profiles/access-profiles.routes'));
app.use('/api/stats', require('./modules/stats/stats.routes'));
app.use('/api/entities', require('./modules/referentials/entities.routes'));
app.use('/api/sites', require('./modules/referentials/sites.routes'));
app.use('/api/warehouses', require('./modules/referentials/warehouses.routes'));
app.use('/api/machines', require('./modules/referentials/machines.routes'));
app.use('/api/employees', require('./modules/employees/employees.routes'));
app.use('/api/rh', require('./modules/rh/rh.routes'));
app.use('/api/rh/pointage', require('./modules/rh/pointage/rh.pointage.routes'));
app.use('/api/rh/evaluation', require('./modules/rh/evaluation/evaluation.referentials.routes'));
app.use('/api/rh/evaluation/templates', require('./modules/rh/evaluation/evaluation.templates.routes'));
app.use('/api/rh/evaluation/campaigns', require('./modules/rh/evaluation/evaluation.campaigns.routes'));
app.use('/api/rh/evaluation/fiches', require('./modules/rh/evaluation/evaluation.routes'));
app.use('/api/products', require('./modules/referentials/products.routes'));
app.use('/api/product-categories', require('./modules/referentials/product-categories.routes'));
app.use('/api/business-units', require('./modules/referentials/business-units.routes'));
app.use('/api/suppliers', require('./modules/referentials/suppliers.routes'));
app.use('/api/workflows', require('./modules/workflow/workflow.routes'));
app.use('/api/purchase-requests', require('./modules/purchase-requests/purchase-requests.routes'));
app.use('/api/purchase-orders', require('./modules/purchase-orders/purchase-orders.routes'));
app.use('/api/attachments', require('./modules/attachments/attachments.routes'));
app.use('/api/notifications', require('./modules/notifications/notifications.routes'));
app.use('/api/dashboard', require('./modules/dashboard/dashboard.routes'));
app.use('/api/settings', require('./modules/settings/settings.routes'));
app.use('/api/kpi', require('./modules/kpi/kpi.routes'));
app.use('/api/liens', require('./modules/liens/liens.routes'));
// Anciens écrans Stock (« Stock du Jour » / « Mouvement Stock ») retirés — refonte grand livre.
// Les tables stock_entries / stock_movements sont conservées en base (données préservées), mais les
// endpoints ne sont plus exposés. À supprimer définitivement après validation de la bascule.
app.use('/api/prices', require('./modules/prices/prices.routes'));
// Refonte Stock (feature/refonte-module-stock) — nouveaux référentiels du Lot 0.
app.use('/api/stock-movement-types', require('./modules/stock/movement-types.routes'));
app.use('/api/stock-locations', require('./modules/stock/locations.routes'));
app.use('/api/stock-mouvements', require('./modules/stock/movements.routes'));
app.use('/api/stock-actuel', require('./modules/stock/current-stock.routes'));
app.use('/api/stock-lots', require('./modules/stock/lots.routes'));
app.use('/api/stock-transferts', require('./modules/stock/transfers.routes'));
app.use('/api/stock-inventaires', require('./modules/stock/inventories.routes'));
app.use('/api/stock-import', require('./modules/stock/import.routes'));
app.use('/api/stock-releve', require('./modules/stock/daily-readings.routes'));
app.use('/api/vehicle-types', require('./modules/logistique/vehicle-types.routes'));
app.use('/api/vehicles', require('./modules/logistique/vehicles.routes'));
app.use('/api/drivers', require('./modules/logistique/drivers.routes'));
app.use('/api/missions', require('./modules/logistique/missions.routes'));
app.use('/api/checklists', require('./modules/logistique/checklists.routes'));
app.use('/api/vehicle-documents', require('./modules/logistique/vehicle-documents.routes'));
app.use('/api/garages', require('./modules/logistique/garages.routes'));
app.use('/api/pannes', require('./modules/logistique/pannes.routes'));
app.use('/api/reparations', require('./modules/logistique/reparations.routes'));
app.use('/api/accidents', require('./modules/logistique/accidents.routes'));
app.use('/api/fuel', require('./modules/logistique/carburant.routes'));
app.use('/api/positions', require('./modules/logistique/positions.routes'));
app.use('/api/logistique/depenses', require('./modules/logistique/depenses/depenses.routes'));
app.use('/api/production', require('./modules/production/production.routes'));
// Module Commerce — Phase D : référentiels & affectations (versements en Phase F).
app.use('/api/commerce/payment-methods', require('./modules/commerce/payment-methods.routes'));
app.use('/api/commerce/banks', require('./modules/commerce/banks.routes'));
app.use('/api/commerce/zones', require('./modules/commerce/zones.routes'));
app.use('/api/commerce/commerciaux', require('./modules/commerce/commerciaux.routes'));
app.use('/api/commerce/assignments', require('./modules/commerce/assignments.routes'));
app.use('/api/commerce/grossistes', require('./modules/commerce/grossistes.routes'));
app.use('/api/commerce/tarifs', require('./modules/commerce/tarifs.routes'));
app.use('/api/commerce/commandes', require('./modules/commerce/commandes/commandes.routes'));
app.use('/api/commerce/versements', require('./modules/commerce/versements.routes'));
app.use('/api/commerce/objectifs', require('./modules/commerce/objectifs.routes'));
app.use('/api/commerce/dashboard', require('./modules/commerce/dashboard.routes'));
app.use('/api/commerce/commissions', require('./modules/commerce/commissions.routes'));
app.use('/api/commerce/rapports', require('./modules/commerce/rapports.routes'));
app.use('/api/reporting', require('./modules/reporting/reporting.routes'));
app.use('/api/commerce/settings', require('./modules/commerce/settings.routes'));
app.use('/api/accounting', require('./modules/accounting/accounting.routes'));
app.use('/api/dsi/referentials', require('./modules/dsi/dsi.referentials.routes'));
app.use('/api/dsi/equipment', require('./modules/dsi/dsi.equipment.routes'));
app.use('/api/dsi/tickets', require('./modules/dsi/dsi.tickets.routes'));
app.use('/api/dsi/maintenance', require('./modules/dsi/dsi.maintenance.routes'));
app.use('/api/dsi/activities', require('./modules/dsi/dsi.activities.routes'));
app.use('/api/dsi/projects', require('./modules/dsi/dsi.projects.routes'));
app.use('/api/dsi/risks', require('./modules/dsi/dsi.risks.routes'));
app.use('/api/dsi/dashboard', require('./modules/dsi/dsi.dashboard.routes'));
app.use('/api/dsi/reports', require('./modules/dsi/dsi.reports.routes'));
app.use('/api/dsi/my', require('./modules/dsi/dsi.self.routes'));
app.use('/api/dsi/settings', require('./modules/dsi/dsi.settings.routes'));
app.use('/api/dsi/licenses', require('./modules/dsi/dsi.licenses.routes'));
app.use('/api/direction', require('./modules/direction/direction.routes'));
// Module « Rapport hebdomadaire BU » — digitalisation du classeur Excel Groupe CCG.
app.use('/api/weekly-reports', require('./modules/weekly-reports/weekly-reports.routes'));
// Module QHSE — Lot 0 : référentiels du laboratoire ; Lot 1 : analyses ; Lot 2 : contrôles
// production + échantillonnage en ligne.
app.use('/api/qhse/referentials', require('./modules/qhse/qhse.referentials.routes'));
app.use('/api/qhse/analyses', require('./modules/qhse/qhse.analyses.routes'));
app.use('/api/qhse/production', require('./modules/qhse/qhse.production.routes'));
app.use('/api/qhse/samplings', require('./modules/qhse/qhse.sampling.routes'));
// Lot 3 : non-conformités / CAPA + libération des lots.
app.use('/api/qhse/nonconformities', require('./modules/qhse/qhse.nc.routes'));
app.use('/api/qhse/liberation', require('./modules/qhse/qhse.liberation.routes'));
// Lot 4 : contrôle des expéditions + tableau de bord.
app.use('/api/qhse/shipments', require('./modules/qhse/qhse.shipment.routes'));
app.use('/api/qhse/dashboard', require('./modules/qhse/qhse.dashboard.routes'));
// Extension Qualité : réclamations clients (QUA-08) + évaluation fournisseurs (QUA-09).
app.use('/api/qhse/complaints', require('./modules/qhse/qhse.complaints.routes'));
app.use('/api/qhse/supplier-evaluations', require('./modules/qhse/qhse.supplier_eval.routes'));
app.use('/api/qhse/supplier-complaints', require('./modules/qhse/qhse.supplier_complaints.routes'));
app.use('/api/qhse/equipment', require('./modules/qhse/qhse.equipment.routes'));
app.use('/api/qhse/audits', require('./modules/qhse/qhse.audits.routes'));
// Volet Hygiène : inspections génériques.
app.use('/api/qhse/inspections', require('./modules/qhse/qhse.hygiene.routes'));
// Volet SST : risques professionnels + accidents.
app.use('/api/qhse/sst/risks', require('./modules/qhse/qhse.sst_risks.routes'));
app.use('/api/qhse/sst/accidents', require('./modules/qhse/qhse.sst_accidents.routes'));
app.use('/api/qhse/documents', require('./modules/qhse/qhse.documents.routes'));
app.use('/api/qhse/actions', require('./modules/qhse/qhse.actions.routes'));
app.use('/api/qhse/mpem', require('./modules/qhse/qhse.mpem.routes'));
app.use('/api/test-data', require('./modules/test-data/test-data.routes'));
// Assistant « CCG Flow » — compagnon à base de règles (nouveautés + FAQ), sans clé IA. Lecture
// ouverte à tout utilisateur authentifié ; administration (personnage, contenus) réservée au super_admin.
app.use('/api/assistant', require('./modules/assistant/assistant.routes'));

app.get('/api/health', (req, res) => res.json({ ok: true }));

// En production, un seul App Service sert à la fois l'API et le build React (§ déploiement Azure,
// SPEC.md) — évite un second service/CORS/domaine à gérer. N'a d'effet que si un build existe :
// en dev local, le frontend tourne séparément via `vite` sur le port 5173.
// - `../public` : structure de déploiement Azure — le CI copie frontend/dist dans backend/public
//   pour que le paquet déployé (juste le dossier backend/) soit autonome.
// - `../../frontend/dist` : repli pour tester un build de prod en local sans cette copie.
const frontendDist = [path.join(__dirname, '../public'), path.join(__dirname, '../../frontend/dist')]
  .find(p => fs.existsSync(p));
if (frontendDist) {
  // Les fichiers de /assets portent un hash dans leur nom (Vite) → cache « immuable » 1 an : le
  // navigateur ne les re-télécharge plus entre deux visites. index.html, sw.js, manifest… restent
  // revalidés (max-age=0) pour que chaque déploiement soit pris en compte immédiatement.
  app.use(express.static(frontendDist, {
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      }
    },
  }));
  app.get(/^(?!\/api\/).*/, (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

app.use(errorHandler);

const PORT = env.port;

async function start() {
  console.log('Application des migrations...');
  await runMigrations();
  app.listen(PORT, () => {
    console.log(`✅ CCG Flow API démarrée sur http://localhost:${PORT}`);
    console.log('   Pense à lancer "npm run seed" la première fois pour peupler la base.');
    // Planificateur des alertes d'échéance des documents véhicule (vérif quotidienne).
    require('./modules/logistique/echeance-alerts').startEcheanceAlerts();
    // Planificateur des alertes de péremption des lots (refonte Stock).
    require('./modules/stock/peremption-alerts').startPeremptionAlerts();
    // Planificateur des alertes d'expiration du permis de travail des employés (RH).
    require('./modules/employees/permis-alerts').startPermisAlerts();
    // Scheduler des rapports planifiés (production/stock/achats par e-mail).
    require('./modules/reporting/scheduler').startReportScheduler();
    // Rappel hebdomadaire (vendredi) aux directeurs de BU : demande de journaliers pour S+1.
    require('./modules/rh/journaliers-reminder').startJournaliersReminder();
    // Planificateur des alertes d'expiration des licences logicielles (DSI).
    require('./modules/dsi/dsi-licence-alerts').startLicenceAlerts();
  });
}

if (require.main === module) {
  start().catch(err => {
    console.error('❌ Impossible de démarrer :', err.message);
    process.exit(1);
  });
}

module.exports = { app, start };
