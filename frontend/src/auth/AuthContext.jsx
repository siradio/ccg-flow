import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import client from '../api/client';
import { MODULE_SUB_KEYS } from '../config/modules';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('erp_token');
    if (!token) { setLoading(false); return; }
    client.get('/auth/me')
      .then(res => setUser(res.data))
      .catch(() => localStorage.removeItem('erp_token'))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await client.post('/auth/login', { email, password });
    localStorage.setItem('erp_token', res.data.token);
    // Une connexion normale solde toute session « en tant que » restée en attente.
    localStorage.removeItem('erp_token_origin');
    // Signale une connexion fraîche : l'assistant se présente alors d'un bulle d'accueil (une seule
    // fois par connexion). Consommé puis effacé par AssistantWidget.
    try { sessionStorage.setItem('ccg-flow-assistant-greet', '1'); } catch { /* stockage indispo */ }
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('erp_token');
    localStorage.removeItem('erp_token_origin');
    setUser(null);
  }, []);

  // « Se connecter en tant que » (super_admin) : récupère un jeton d'impersonation, met de côté le
  // jeton de l'administrateur (pour y revenir) et bascule la session courante sur la cible.
  const impersonate = useCallback(async (userId) => {
    const res = await client.post(`/auth/impersonate/${userId}`);
    const adminToken = localStorage.getItem('erp_token');
    if (adminToken) localStorage.setItem('erp_token_origin', adminToken);
    localStorage.setItem('erp_token', res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  // Revenir à son propre compte : restaure le jeton de l'administrateur mis de côté et recharge le
  // profil réel. Sans jeton d'origine (ex. onglet rouvert), on retombe simplement sur /auth/me.
  const stopImpersonation = useCallback(async () => {
    const origin = localStorage.getItem('erp_token_origin');
    if (origin) {
      localStorage.setItem('erp_token', origin);
      localStorage.removeItem('erp_token_origin');
    }
    const res = await client.get('/auth/me');
    setUser(res.data);
    return res.data;
  }, []);

  // Changement de mot de passe par l'utilisateur lui-même (écran imposé à la connexion ou volontaire).
  // Met à jour l'utilisateur courant (le drapeau must_change_password retombe à faux).
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const res = await client.post('/auth/change-password', { currentPassword, newPassword });
    setUser(res.data.user);
    return res.data.user;
  }, []);

  // Recharge l'utilisateur courant depuis le serveur (après un changement de droits/état côté admin).
  const refreshUser = useCallback(async () => {
    const res = await client.get('/auth/me');
    setUser(res.data);
    return res.data;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, changePassword, refreshUser, impersonate, stopImpersonation, impersonating: !!user?.impersonated }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

// L'utilisateur détient-il ce rôle sur cette entité (ou super_admin, qui a accès partout) ?
export function hasRoleOnEntity(user, roleCode, entityId) {
  if (!user) return false;
  return user.roles.some(r => r.role_code === 'super_admin' || (r.role_code === roleCode && Number(r.entity_id) === Number(entityId)));
}

export function hasAnyRoleOnEntity(user, entityId) {
  if (!user) return false;
  return user.roles.some(r => r.role_code === 'super_admin' || Number(r.entity_id) === Number(entityId));
}

export function isSuperAdmin(user) {
  return !!user && user.roles.some(r => r.role_code === 'super_admin');
}

// "support_it" : gestion des utilisateurs (comptes, rôles, accès aux modules) sans être
// super_admin — miroir de permissions.js côté serveur (isUserAdmin).
export function isUserAdmin(user) {
  return isSuperAdmin(user) || (!!user && user.roles.some(r => r.role_code === 'support_it'));
}

// Accès par sous-module (RH, Achats, Stock du Jour, Mouvement Stock, un référentiel précis...) —
// couche indépendante des rôles de workflow ci-dessus, miroir de permissions.js côté backend.
// Hiérarchie stricte : consultation < ajout < edition. super_admin = toujours 'edition' partout.
const NIVEAUX = ['consultation', 'ajout', 'edition'];

export function subModuleNiveau(user, subModuleKey) {
  if (isSuperAdmin(user)) return 'edition';
  const row = (user?.subModules || []).find(s => s.sub_module_key === subModuleKey);
  return row ? row.niveau : null;
}

export function hasSubModuleLevel(user, subModuleKey, minNiveau = 'consultation') {
  const niveau = subModuleNiveau(user, subModuleKey);
  if (!niveau) return false;
  return NIVEAUX.indexOf(niveau) >= NIVEAUX.indexOf(minNiveau);
}

// Dérivé de MODULE_SUB_KEYS (config/modules.js) : vrai si l'utilisateur a accès à AU MOINS UN
// sous-module de ce module — sert uniquement à décider si un lien de nav de premier niveau doit
// s'afficher, jamais à gater un écran précis (chaque écran gate sur son propre sous-module).
export function hasModuleAccess(user, moduleKey) {
  if (isSuperAdmin(user)) return true;
  const keys = MODULE_SUB_KEYS[moduleKey]?.length ? MODULE_SUB_KEYS[moduleKey] : [moduleKey];
  return keys.some(k => hasSubModuleLevel(user, k));
}

// Accès par Business Unit (module Stock du Jour) — miroir de permissions.js côté backend.
// Sans AUCUN octroi : lecture seule sur toutes les BU. Avec au moins un octroi : restreint
// à ces BU précises, en lecture ET en écriture.
export function canWriteBusinessUnit(user, businessUnitId) {
  if (isSuperAdmin(user)) return true;
  return !!user && (user.businessUnits || []).map(Number).includes(Number(businessUnitId));
}

export function entitiesForRole(user, roleCode) {
  if (!user) return [];
  if (isSuperAdmin(user)) return 'all';
  return user.roles.filter(r => r.role_code === roleCode).map(r => r.entity_id);
}
