import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import ChangePasswordPage from './pages/ChangePassword';
import RequireModule from './components/RequireModule';
import RequireAdmin from './components/RequireAdmin';
import Dashboard from './pages/Dashboard/Dashboard';
import DirectionDashboard from './pages/Direction/DirectionDashboard';
import ListPage from './pages/PurchaseRequests/ListPage';
import CreatePage from './pages/PurchaseRequests/CreatePage';
import DetailPage from './pages/PurchaseRequests/DetailPage';
import PurchaseReportPage from './pages/PurchaseRequests/ReportPage';
import ChargesTrackingPage from './pages/PurchaseRequests/ChargesTrackingPage';
import FeeTypesPage from './pages/PurchaseRequests/FeeTypesPage';
import ReceptionMotifsPage from './pages/PurchaseRequests/ReceptionMotifsPage';
import ReferentialsIndex from './pages/Referentials/ReferentialsIndex';
import LogistiqueIndex from './pages/Logistique/LogistiqueIndex';
import ChecklistsPage from './pages/Logistique/ChecklistsPage';
import LogistiqueDocuments from './pages/Logistique/LogistiqueDocuments';
import PannesPage from './pages/Logistique/PannesPage';
import LogistiqueGarages from './pages/Logistique/LogistiqueGarages';
import AccidentsPage from './pages/Logistique/AccidentsPage';
import CartographiePage from './pages/Logistique/CartographiePage';
import CarburantPage from './pages/Logistique/CarburantPage';
import DepensesConfig from './pages/Logistique/DepensesConfig';
import DepensesListPage from './pages/Logistique/DepensesListPage';
import DepenseDetailPage from './pages/Logistique/DepenseDetailPage';
import DepensesDashboard from './pages/Logistique/DepensesDashboard';
import LiensPage from './pages/Liens/LiensPage';
import UsersListPage from './pages/Admin/Users/ListPage';
import UsersDetailPage from './pages/Admin/Users/DetailPage';
import Statistiques from './pages/Admin/Statistiques';
import WorkflowConfig from './pages/Admin/WorkflowConfig';
import EmailSettings from './pages/Admin/EmailSettings';
import DocumentsBranding from './pages/Admin/DocumentsBranding';
import LoginBackground from './pages/Admin/LoginBackground';
import AdminAssistant from './pages/Admin/Assistant';
import ScheduledReports from './pages/Admin/ScheduledReports';
import TestData from './pages/Admin/TestData';
import EmployeesListPage from './pages/Employees/ListPage';
import EmployeesFormPage from './pages/Employees/FormPage';
import { MesDemandes, AValider, ToutesDemandes } from './pages/RH/RhList';
import AbsenceForm from './pages/RH/AbsenceForm';
import CongeForm from './pages/RH/CongeForm';
import RecrutementForm from './pages/RH/RecrutementForm';
import CdiForm from './pages/RH/CdiForm';
import RhDashboard from './pages/RH/RhDashboard';
import RhParametres, { RhConfigTypes, RhConfigJournaliers, RhConfigFeries } from './pages/RH/RhParametres';
import RhPointageMapping from './pages/RH/RhPointageMapping';
import RhPointageImport from './pages/RH/RhPointageImport';
import RhPointages from './pages/RH/RhPointages';
import RhPointageParams from './pages/RH/RhPointageParams';
import RhPointageRecap from './pages/RH/RhPointageRecap';
import Competences from './pages/RH/Competences';
import Modeles from './pages/RH/Modeles';
import ModeleForm from './pages/RH/ModeleForm';
import Campagnes from './pages/RH/Campagnes';
import Evaluations from './pages/RH/Evaluations';
import EvaluationDetail from './pages/RH/EvaluationDetail';
import DemandeDetail from './pages/RH/DemandeDetail';
import JournaliersForm from './pages/RH/JournaliersForm';
import StockReferentiels from './pages/Stock/StockReferentiels';
import StockTableauBord from './pages/Stock/StockTableauBord';
import MouvementForm from './pages/Stock/MouvementForm';
import MouvementMP from './pages/Stock/MouvementMP';
import MouvementsJournal from './pages/Stock/MouvementsJournal';
import StockActuel from './pages/Stock/StockActuel';
import StockLots from './pages/Stock/StockLots';
import StockValorisation from './pages/Stock/StockValorisation';
import StockTransferts from './pages/Stock/StockTransferts';
import StockInventaires from './pages/Stock/StockInventaires';
import StockImport from './pages/Stock/StockImport';
import StockReleveJour from './pages/Stock/StockReleveJour';
import ProductionReleve from './pages/Production/ProductionReleve';
import RapportsHebdoList from './pages/RapportsHebdo/RapportsHebdoList';
import RapportHebdoDetail from './pages/RapportsHebdo/RapportHebdoDetail';
import CommerceIndex from './pages/Commerce/CommerceIndex';
import TarifsPage from './pages/Commerce/TarifsPage';
import CommandesList from './pages/Commerce/CommandesList';
import CommandesDashboard from './pages/Commerce/CommandesDashboard';
import CommandeForm from './pages/Commerce/CommandeForm';
import CommandeDetail from './pages/Commerce/CommandeDetail';
import CommerceParametres from './pages/Commerce/CommerceParametres';
import VersementsList from './pages/Commerce/VersementsList';
import VersementForm from './pages/Commerce/VersementForm';
import VersementDetail from './pages/Commerce/VersementDetail';
import DashboardCommerce from './pages/Commerce/DashboardCommerce';
import ObjectifsPage from './pages/Commerce/ObjectifsPage';
import CommercialFiche from './pages/Commerce/CommercialFiche';
import CommercialVehicles from './pages/Commerce/CommercialVehicles';
import CommerceImport from './pages/Commerce/CommerceImport';
import CommissionsPage from './pages/Commerce/CommissionsPage';
import RapportsPage from './pages/Commerce/RapportsPage';
import PricesHistoryPage from './pages/Prices/HistoryPage';
import PricesChartPage from './pages/Prices/ChartPage';
import AchatsQueue from './pages/Accounting/AchatsQueue';
import AchatsDetail from './pages/Accounting/AchatsDetail';
import BdcCommercial from './pages/Accounting/BdcCommercial';
import DsiHome from './pages/DSI/DsiHome';
import DsiReferentiels from './pages/DSI/DsiReferentiels';
import LicensesList from './pages/DSI/LicensesList';
import ParcList from './pages/DSI/ParcList';
import ParcDetail from './pages/DSI/ParcDetail';
import Affectations from './pages/DSI/Affectations';
import MonMateriel from './pages/DSI/MonMateriel';
import TicketsList from './pages/DSI/TicketsList';
import TicketDetail from './pages/DSI/TicketDetail';
import SignalerIncident from './pages/DSI/SignalerIncident';
import MesTickets from './pages/DSI/MesTickets';
import MonTicket from './pages/DSI/MonTicket';
import MaintenanceList from './pages/DSI/MaintenanceList';
import ActivitesList from './pages/DSI/ActivitesList';
import ProjetsList from './pages/DSI/ProjetsList';
import ProjetDetail from './pages/DSI/ProjetDetail';
import RisquesList from './pages/DSI/RisquesList';
import DsiDashboard from './pages/DSI/DsiDashboard';
import RapportsList from './pages/DSI/RapportsList';
import RapportDetail from './pages/DSI/RapportDetail';
import RequireRh from './components/RequireRh';
import CarteVisite from './pages/Outils/CarteVisite';
import Signature from './pages/Outils/Signature';
import QhseHome from './pages/QHSE/QhseHome';
import QhseReferentiels from './pages/QHSE/QhseReferentiels';
import QhseMpemReferentiels from './pages/QHSE/QhseMpemReferentiels';
import QhseMpemQualif from './pages/QHSE/QhseMpemQualif';
import QhseMpemQualifDetail from './pages/QHSE/QhseMpemQualifDetail';
import QhseMpemReception from './pages/QHSE/QhseMpemReception';
import QhseMpemReceptionDetail from './pages/QHSE/QhseMpemReceptionDetail';
import QhseMpemDashboard from './pages/QHSE/QhseMpemDashboard';
import QhseAnalyses from './pages/QHSE/QhseAnalyses';
import QhseSampleDetail from './pages/QHSE/QhseSampleDetail';
import QhseAnalyseDetail from './pages/QHSE/QhseAnalyseDetail';
import QhseProduction from './pages/QHSE/QhseProduction';
import QhseProductionDetail from './pages/QHSE/QhseProductionDetail';
import QhseSampling from './pages/QHSE/QhseSampling';
import QhseSamplingDetail from './pages/QHSE/QhseSamplingDetail';
import QhseNC from './pages/QHSE/QhseNC';
import QhseNCDetail from './pages/QHSE/QhseNCDetail';
import QhseLiberation from './pages/QHSE/QhseLiberation';
import QhseShipments from './pages/QHSE/QhseShipments';
import QhseShipmentDetail from './pages/QHSE/QhseShipmentDetail';
import QhseDashboard from './pages/QHSE/QhseDashboard';
import QhseComplaints from './pages/QHSE/QhseComplaints';
import QhseComplaintDetail from './pages/QHSE/QhseComplaintDetail';
import QhseSupplierEval from './pages/QHSE/QhseSupplierEval';
import QhseSupplierComplaints from './pages/QHSE/QhseSupplierComplaints';
import QhseSupplierComplaintDetail from './pages/QHSE/QhseSupplierComplaintDetail';
import QhseEquipment from './pages/QHSE/QhseEquipment';
import QhseEquipmentDetail from './pages/QHSE/QhseEquipmentDetail';
import QhseAudits from './pages/QHSE/QhseAudits';
import QhseAuditDetail from './pages/QHSE/QhseAuditDetail';
import QhseInspections from './pages/QHSE/QhseInspections';
import QhseInspectionDetail from './pages/QHSE/QhseInspectionDetail';
import QhseSstRisks from './pages/QHSE/QhseSstRisks';
import QhseSstAccidents from './pages/QHSE/QhseSstAccidents';
import QhseSstAccidentDetail from './pages/QHSE/QhseSstAccidentDetail';
import QhseDocuments from './pages/QHSE/QhseDocuments';
import QhseActions from './pages/QHSE/QhseActions';

const DSI_ANY = ['dsi.support', 'dsi.dashboard', 'dsi.parc', 'dsi.affectations', 'dsi.maintenance', 'dsi.tickets', 'dsi.activites', 'dsi.projets', 'dsi.risques', 'dsi.rapports', 'dsi.referentiels'];
// Module QHSE — sous-modules accessibles (s'étoffe au fil des lots).
const QHSE_ANY = ['qhse.labo', 'qhse.production', 'qhse.sampling', 'qhse.nc', 'qhse.liberation', 'qhse.expeditions', 'qhse.dashboard', 'qhse.complaints', 'qhse.supplier_eval', 'qhse.supplier_complaints', 'qhse.equipment', 'qhse.audits', 'qhse.hygiene', 'qhse.sst_risks', 'qhse.sst_accidents', 'qhse.documents', 'qhse.actions', 'qhse.referentiels'];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />
        <Route path="mon-mot-de-passe" element={<ChangePasswordPage />} />
        <Route path="direction" element={<RequireModule subModule="direction"><DirectionDashboard /></RequireModule>} />
        <Route path="purchase-requests" element={<RequireModule subModule="achats"><ListPage /></RequireModule>} />
        <Route path="purchase-requests/new" element={<RequireModule subModule="achats"><CreatePage /></RequireModule>} />
        <Route path="purchase-requests/rapport" element={<RequireModule subModule="achats"><PurchaseReportPage /></RequireModule>} />
        <Route path="purchase-requests/suivi-charges" element={<RequireModule subModule="achats"><ChargesTrackingPage /></RequireModule>} />
        <Route path="purchase-requests/frais" element={<RequireModule subModule="achats"><FeeTypesPage /></RequireModule>} />
        <Route path="purchase-requests/motifs-reception" element={<RequireModule subModule="achats"><ReceptionMotifsPage /></RequireModule>} />
        <Route path="purchase-requests/:id" element={<RequireModule subModule="achats"><DetailPage /></RequireModule>} />
        <Route path="liens" element={<RequireModule subModule="liens"><LiensPage /></RequireModule>} />
        <Route path="liens/:categorie" element={<RequireModule subModule="liens"><LiensPage /></RequireModule>} />
        <Route path="employees" element={<RequireModule subModule="rh"><EmployeesListPage /></RequireModule>} />
        <Route path="employees/new" element={<RequireModule subModule="rh" minNiveau="ajout"><EmployeesFormPage /></RequireModule>} />
        <Route path="employees/:id" element={<RequireModule subModule="rh"><EmployeesFormPage /></RequireModule>} />
        {/* Demandes RH (absence…) : self-service, ouvert à tout utilisateur authentifié. Les droits
            fins (voir/valider) sont gérés côté serveur ; la sous-nav masque « À valider »/« Toutes ». */}
        {/* Module Comptabilité — Traitement des documents métier (V1 : BDC achat). */}
        <Route path="comptabilite" element={<Navigate to="/comptabilite/traitement/achats" replace />} />
        <Route path="comptabilite/traitement" element={<Navigate to="/comptabilite/traitement/achats" replace />} />
        <Route path="comptabilite/traitement/achats" element={<RequireModule subModule="comptabilite.achats"><AchatsQueue /></RequireModule>} />
        <Route path="comptabilite/traitement/achats/:id" element={<RequireModule subModule="comptabilite.achats"><AchatsDetail /></RequireModule>} />
        <Route path="comptabilite/traitement/bons-de-commande" element={<RequireModule subModule="comptabilite.bdc"><BdcCommercial /></RequireModule>} />
        {/* Module DSI (L0 : référentiels ; les autres sections arrivent aux lots suivants) */}
        <Route path="dsi" element={<RequireModule subModule={DSI_ANY}><DsiHome /></RequireModule>} />
        <Route path="dsi/tableau-bord" element={<RequireModule subModule="dsi.dashboard"><DsiDashboard /></RequireModule>} />
        <Route path="dsi/mon-materiel" element={<RequireModule subModule="dsi.support"><MonMateriel /></RequireModule>} />
        <Route path="dsi/parc" element={<RequireModule subModule="dsi.parc"><ParcList /></RequireModule>} />
        <Route path="dsi/parc/:id" element={<RequireModule subModule="dsi.parc"><ParcDetail /></RequireModule>} />
        <Route path="dsi/affectations" element={<RequireModule subModule="dsi.affectations"><Affectations /></RequireModule>} />
        <Route path="dsi/tickets" element={<RequireModule subModule="dsi.tickets"><TicketsList /></RequireModule>} />
        <Route path="dsi/tickets/:id" element={<RequireModule subModule="dsi.tickets"><TicketDetail /></RequireModule>} />
        <Route path="dsi/signaler" element={<RequireModule subModule="dsi.support"><SignalerIncident /></RequireModule>} />
        <Route path="dsi/mes-tickets" element={<RequireModule subModule="dsi.support"><MesTickets /></RequireModule>} />
        <Route path="dsi/mes-tickets/:id" element={<RequireModule subModule="dsi.support"><MonTicket /></RequireModule>} />
        <Route path="dsi/maintenance" element={<RequireModule subModule="dsi.maintenance"><MaintenanceList /></RequireModule>} />
        <Route path="dsi/activites" element={<RequireModule subModule="dsi.activites"><ActivitesList /></RequireModule>} />
        <Route path="dsi/projets" element={<RequireModule subModule="dsi.projets"><ProjetsList /></RequireModule>} />
        <Route path="dsi/projets/:id" element={<RequireModule subModule="dsi.projets"><ProjetDetail /></RequireModule>} />
        <Route path="dsi/risques" element={<RequireModule subModule="dsi.risques"><RisquesList /></RequireModule>} />
        <Route path="dsi/rapports" element={<RequireModule subModule="dsi.rapports"><RapportsList /></RequireModule>} />
        <Route path="dsi/rapports/:id" element={<RequireModule subModule="dsi.rapports"><RapportDetail /></RequireModule>} />
        <Route path="dsi/licences" element={<RequireModule subModule="dsi.licences"><LicensesList /></RequireModule>} />
        <Route path="dsi/referentiels" element={<RequireModule subModule="dsi.referentiels"><DsiReferentiels /></RequireModule>} />

        <Route path="rh/dashboard" element={<RequireRh><RhDashboard /></RequireRh>} />
        <Route path="rh/mes-demandes" element={<RequireRh><MesDemandes /></RequireRh>} />
        <Route path="rh/a-valider" element={<RequireRh><AValider /></RequireRh>} />
        <Route path="rh/toutes" element={<RequireRh><ToutesDemandes /></RequireRh>} />
        <Route path="rh/parametres" element={<RequireRh><RhParametres /></RequireRh>} />
        <Route path="rh/pointage/recap" element={<RequireRh><RhPointageRecap /></RequireRh>} />
        <Route path="rh/pointage/import" element={<RequireRh><RhPointageImport /></RequireRh>} />
        <Route path="rh/pointage/liste" element={<RequireRh><RhPointages /></RequireRh>} />
        <Route path="rh/pointage/rapprochement" element={<RequireRh><RhPointageMapping /></RequireRh>} />
        <Route path="rh/pointage/parametres" element={<RequireRh><RhPointageParams /></RequireRh>} />
        <Route path="rh/config/types" element={<RequireRh><RhConfigTypes /></RequireRh>} />
        <Route path="rh/config/journaliers" element={<RequireRh><RhConfigJournaliers /></RequireRh>} />
        <Route path="rh/config/feries" element={<RequireRh><RhConfigFeries /></RequireRh>} />
        <Route path="rh/competences" element={<RequireRh><Competences /></RequireRh>} />
        <Route path="rh/evaluation/campagnes" element={<RequireRh><Campagnes /></RequireRh>} />
        <Route path="rh/evaluation/fiches" element={<RequireRh><Evaluations /></RequireRh>} />
        <Route path="rh/evaluation/fiches/:id" element={<RequireRh><EvaluationDetail /></RequireRh>} />
        <Route path="rh/evaluation/modeles" element={<RequireRh><Modeles /></RequireRh>} />
        <Route path="rh/evaluation/modeles/new" element={<RequireRh><ModeleForm /></RequireRh>} />
        <Route path="rh/evaluation/modeles/:id" element={<RequireRh><ModeleForm /></RequireRh>} />
        <Route path="rh/demandes/absence/new" element={<RequireRh><AbsenceForm /></RequireRh>} />
        <Route path="rh/demandes/conge/new" element={<RequireRh><CongeForm /></RequireRh>} />
        <Route path="rh/demandes/recrutement/new" element={<RequireRh><RecrutementForm /></RequireRh>} />
        <Route path="rh/demandes/cdi/new" element={<RequireRh><CdiForm /></RequireRh>} />
        <Route path="rh/demandes/journaliers/new" element={<RequireRh><JournaliersForm /></RequireRh>} />
        {/* Ancien lien direct → le suivi journaliers est désormais un onglet du tableau de bord RH. */}
        <Route path="rh/journaliers/dashboard" element={<Navigate to="/rh/dashboard" replace />} />
        <Route path="rh/demandes/:id" element={<RequireRh><DemandeDetail /></RequireRh>} />
        {/* Fusionné dans le Tableau de bord (onglets Vue globale/Achats/RH/Stock) — redirige les liens/habitudes existants. */}
        <Route path="kpi" element={<Navigate to="/" replace />} />
        <Route path="stock/referentiels" element={<RequireModule subModule="stock.referentiels"><StockReferentiels /></RequireModule>} />
        <Route path="stock/tableau-bord" element={<RequireModule subModule="stock.tableau_bord"><StockTableauBord /></RequireModule>} />
        <Route path="stock/releve-jour" element={<RequireModule subModule="stock.releve_jour"><StockReleveJour /></RequireModule>} />
        <Route path="stock/saisie-mouvement" element={<RequireModule subModule="stock.saisie"><MouvementForm /></RequireModule>} />
        <Route path="stock/saisie-mp" element={<RequireModule subModule="stock.saisie"><MouvementMP /></RequireModule>} />
        <Route path="stock/journal" element={<RequireModule subModule="stock.consultation"><MouvementsJournal /></RequireModule>} />
        <Route path="stock/etat" element={<RequireModule subModule="stock.consultation"><StockActuel /></RequireModule>} />
        <Route path="stock/lots" element={<RequireModule subModule="stock.consultation"><StockLots /></RequireModule>} />
        <Route path="stock/valorisation" element={<RequireModule subModule="stock.valorisation"><StockValorisation /></RequireModule>} />
        <Route path="stock/transferts" element={<RequireModule subModule="stock.transferts"><StockTransferts /></RequireModule>} />
        <Route path="stock/inventaires" element={<RequireModule subModule="stock.inventaires"><StockInventaires /></RequireModule>} />
        <Route path="stock/import" element={<RequireModule subModule="stock.import"><StockImport /></RequireModule>} />
        <Route path="commerce/tableau-bord" element={<RequireModule subModule="commerce.tableau_bord"><DashboardCommerce /></RequireModule>} />
        <Route path="commerce/objectifs" element={<RequireModule subModule="commerce.objectifs"><ObjectifsPage /></RequireModule>} />
        <Route path="commerce/commissions" element={<RequireModule subModule="commerce.commissions"><CommissionsPage /></RequireModule>} />
        <Route path="commerce/rapports" element={<RequireModule subModule="commerce.rapports"><RapportsPage /></RequireModule>} />
        <Route path="commerce/versements" element={<RequireModule subModule="commerce.versements"><VersementsList /></RequireModule>} />
        <Route path="commerce/versements/new" element={<RequireModule subModule="commerce.versements" minNiveau="ajout"><VersementForm /></RequireModule>} />
        <Route path="commerce/versements/:id" element={<RequireModule subModule="commerce.versements"><VersementDetail /></RequireModule>} />
        <Route path="commerce/versements/:id/edit" element={<RequireModule subModule="commerce.versements" minNiveau="edition"><VersementForm /></RequireModule>} />
        <Route path="commerce/import" element={<RequireModule subModule="commerce.versements" minNiveau="ajout"><CommerceImport /></RequireModule>} />
        <Route path="commerce/parametres" element={<RequireModule subModule="commerce.parametres"><CommerceParametres /></RequireModule>} />
        <Route path="commerce/commerciaux/:id" element={<RequireModule subModule="commerce.commerciaux"><CommercialFiche /></RequireModule>} />
        <Route path="commerce/affectation-vehicule" element={<RequireModule subModule="commerce.commerciaux"><CommercialVehicles /></RequireModule>} />
        <Route path="commerce/tarifs" element={<RequireModule subModule="commerce.parametres"><TarifsPage /></RequireModule>} />
        <Route path="commerce/commandes" element={<RequireModule subModule="commerce.commandes"><CommandesList /></RequireModule>} />
        <Route path="commerce/commandes/dashboard" element={<RequireModule subModule="commerce.commandes"><CommandesDashboard /></RequireModule>} />
        <Route path="commerce/commandes/new" element={<RequireModule subModule="commerce.commandes" minNiveau="ajout"><CommandeForm /></RequireModule>} />
        <Route path="commerce/commandes/new/:type" element={<RequireModule subModule="commerce.commandes" minNiveau="ajout"><CommandeForm /></RequireModule>} />
        <Route path="commerce/commandes/:id" element={<RequireModule subModule="commerce.commandes"><CommandeDetail /></RequireModule>} />
        <Route path="commerce/commandes/:id/edit" element={<RequireModule subModule="commerce.commandes" minNiveau="edition"><CommandeForm /></RequireModule>} />
        <Route path="commerce/:type" element={<RequireModule subModule={['commerce.commerciaux', 'commerce.parametres']}><CommerceIndex /></RequireModule>} />
        <Route path="production/releve" element={<RequireModule subModule="production.releve"><ProductionReleve /></RequireModule>} />
        <Route path="production/suivi" element={<RequireModule subModule="production.suivi"><ProductionReleve /></RequireModule>} />
        <Route path="rapports-hebdo" element={<RequireModule subModule={['rapports_hebdo.saisie', 'rapports_hebdo.synthese', 'rapports_hebdo.dashboard']}><RapportsHebdoList /></RequireModule>} />
        <Route path="rapports-hebdo/:id" element={<RequireModule subModule={['rapports_hebdo.saisie', 'rapports_hebdo.synthese']}><RapportHebdoDetail /></RequireModule>} />
        <Route path="prices/historique" element={<RequireModule subModule="referentiels.prix"><PricesHistoryPage /></RequireModule>} />
        <Route path="prices/graphique" element={<RequireModule subModule="referentiels.prix"><PricesChartPage /></RequireModule>} />
        {/* Outils — générateurs natifs (carte de visite, signature e-mail), pré-remplis depuis le
            compte connecté. Ouverts à tout utilisateur authentifié : pas de gating par sous-module. */}
        <Route path="outils/carte-visite" element={<CarteVisite />} />
        <Route path="outils/signature" element={<Signature />} />
        {/* Module QHSE — Lot 0 : socle & référentiels du laboratoire. */}
        <Route path="qhse" element={<RequireModule subModule={QHSE_ANY}><QhseHome /></RequireModule>} />
        <Route path="qhse/referentiels" element={<RequireModule subModule="qhse.referentiels"><QhseReferentiels /></RequireModule>} />
        <Route path="qhse/mpem" element={<RequireModule subModule="qhse.mpem_ref"><QhseMpemReferentiels /></RequireModule>} />
        <Route path="qhse/mpem/qualif" element={<RequireModule subModule="qhse.mpem_qualif"><QhseMpemQualif /></RequireModule>} />
        <Route path="qhse/mpem/qualif/:id" element={<RequireModule subModule="qhse.mpem_qualif"><QhseMpemQualifDetail /></RequireModule>} />
        <Route path="qhse/mpem/reception" element={<RequireModule subModule="qhse.mpem_reception"><QhseMpemReception /></RequireModule>} />
        <Route path="qhse/mpem/reception/:id" element={<RequireModule subModule="qhse.mpem_reception"><QhseMpemReceptionDetail /></RequireModule>} />
        <Route path="qhse/mpem/tableau-de-bord" element={<RequireModule subModule="qhse.mpem_dashboard"><QhseMpemDashboard /></RequireModule>} />
        <Route path="qhse/analyses" element={<RequireModule subModule="qhse.labo"><QhseAnalyses /></RequireModule>} />
        <Route path="qhse/analyses/echantillon/:id" element={<RequireModule subModule="qhse.labo"><QhseSampleDetail /></RequireModule>} />
        <Route path="qhse/analyses/:id" element={<RequireModule subModule="qhse.labo"><QhseAnalyseDetail /></RequireModule>} />
        {/* Module QHSE — Lot 2 : contrôles production + échantillonnage en ligne. */}
        <Route path="qhse/production" element={<RequireModule subModule="qhse.production"><QhseProduction /></RequireModule>} />
        <Route path="qhse/production/:id" element={<RequireModule subModule="qhse.production"><QhseProductionDetail /></RequireModule>} />
        <Route path="qhse/echantillonnage" element={<RequireModule subModule="qhse.sampling"><QhseSampling /></RequireModule>} />
        <Route path="qhse/echantillonnage/:id" element={<RequireModule subModule="qhse.sampling"><QhseSamplingDetail /></RequireModule>} />
        {/* Module QHSE — Lot 3 : non-conformités / CAPA + libération des lots. */}
        <Route path="qhse/non-conformites" element={<RequireModule subModule="qhse.nc"><QhseNC /></RequireModule>} />
        <Route path="qhse/non-conformites/:id" element={<RequireModule subModule="qhse.nc"><QhseNCDetail /></RequireModule>} />
        <Route path="qhse/liberation" element={<RequireModule subModule="qhse.liberation"><QhseLiberation /></RequireModule>} />
        {/* Module QHSE — Lot 4 : contrôle des expéditions + tableau de bord. */}
        <Route path="qhse/expeditions" element={<RequireModule subModule="qhse.expeditions"><QhseShipments /></RequireModule>} />
        <Route path="qhse/expeditions/:id" element={<RequireModule subModule="qhse.expeditions"><QhseShipmentDetail /></RequireModule>} />
        <Route path="qhse/tableau-de-bord" element={<RequireModule subModule="qhse.dashboard"><QhseDashboard /></RequireModule>} />
        {/* Extension Qualité : réclamations clients (QUA-08). */}
        <Route path="qhse/reclamations" element={<RequireModule subModule="qhse.complaints"><QhseComplaints /></RequireModule>} />
        <Route path="qhse/reclamations/:id" element={<RequireModule subModule="qhse.complaints"><QhseComplaintDetail /></RequireModule>} />
        <Route path="qhse/fournisseurs" element={<RequireModule subModule="qhse.supplier_eval"><QhseSupplierEval /></RequireModule>} />
        <Route path="qhse/fournisseurs/reclamations" element={<RequireModule subModule="qhse.supplier_complaints"><QhseSupplierComplaints /></RequireModule>} />
        <Route path="qhse/fournisseurs/reclamations/:id" element={<RequireModule subModule="qhse.supplier_complaints"><QhseSupplierComplaintDetail /></RequireModule>} />
        <Route path="qhse/equipements" element={<RequireModule subModule="qhse.equipment"><QhseEquipment /></RequireModule>} />
        <Route path="qhse/equipements/:id" element={<RequireModule subModule="qhse.equipment"><QhseEquipmentDetail /></RequireModule>} />
        <Route path="qhse/audits" element={<RequireModule subModule="qhse.audits"><QhseAudits /></RequireModule>} />
        <Route path="qhse/audits/:id" element={<RequireModule subModule="qhse.audits"><QhseAuditDetail /></RequireModule>} />
        <Route path="qhse/inspections" element={<RequireModule subModule="qhse.hygiene"><QhseInspections /></RequireModule>} />
        <Route path="qhse/inspections/:id" element={<RequireModule subModule="qhse.hygiene"><QhseInspectionDetail /></RequireModule>} />
        <Route path="qhse/sst/risques" element={<RequireModule subModule="qhse.sst_risks"><QhseSstRisks /></RequireModule>} />
        <Route path="qhse/sst/accidents" element={<RequireModule subModule="qhse.sst_accidents"><QhseSstAccidents /></RequireModule>} />
        <Route path="qhse/sst/accidents/:id" element={<RequireModule subModule="qhse.sst_accidents"><QhseSstAccidentDetail /></RequireModule>} />
        <Route path="qhse/documents" element={<RequireModule subModule="qhse.documents"><QhseDocuments /></RequireModule>} />
        <Route path="qhse/actions" element={<RequireModule subModule="qhse.actions"><QhseActions /></RequireModule>} />
        <Route path="referentials/:type" element={<ReferentialsIndex />} />
        <Route path="logistique/checklists" element={<ChecklistsPage />} />
        <Route path="logistique/documents" element={<LogistiqueDocuments />} />
        <Route path="logistique/pannes" element={<PannesPage />} />
        <Route path="logistique/garages" element={<LogistiqueGarages />} />
        <Route path="logistique/accidents" element={<AccidentsPage />} />
        <Route path="logistique/cartographie" element={<CartographiePage />} />
        <Route path="logistique/carburant" element={<CarburantPage />} />
        <Route path="logistique/depenses" element={<RequireModule subModule="logistique.depenses"><DepensesListPage /></RequireModule>} />
        <Route path="logistique/depenses/dashboard" element={<RequireModule subModule="logistique.depenses"><DepensesDashboard /></RequireModule>} />
        <Route path="logistique/depenses/config" element={<RequireModule subModule="logistique.depenses"><DepensesConfig /></RequireModule>} />
        <Route path="logistique/depenses/:id" element={<RequireModule subModule="logistique.depenses"><DepenseDetailPage /></RequireModule>} />
        <Route path="logistique/:type" element={<LogistiqueIndex />} />
        <Route path="admin/users" element={<RequireAdmin level="user"><UsersListPage /></RequireAdmin>} />
        <Route path="admin/users/:id" element={<RequireAdmin level="user"><UsersDetailPage /></RequireAdmin>} />
        <Route path="admin/stats" element={<RequireAdmin level="user"><Statistiques /></RequireAdmin>} />
        <Route path="admin/workflow" element={<RequireAdmin><WorkflowConfig /></RequireAdmin>} />
        <Route path="admin/email" element={<RequireAdmin><EmailSettings /></RequireAdmin>} />
        <Route path="admin/documents" element={<RequireAdmin><DocumentsBranding /></RequireAdmin>} />
        <Route path="admin/login-background" element={<RequireAdmin><LoginBackground /></RequireAdmin>} />
        <Route path="admin/assistant" element={<RequireAdmin><AdminAssistant /></RequireAdmin>} />
        <Route path="admin/scheduled-reports" element={<RequireAdmin><ScheduledReports /></RequireAdmin>} />
        <Route path="admin/test-data" element={<RequireAdmin><TestData /></RequireAdmin>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
