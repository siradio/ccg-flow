import { useEffect, useState } from 'react';
import client from '../api/client';

// Habillage de fête (accent « fete ») exposé publiquement sur /public/login-ticker. On le partage
// entre les écrans de l'appli connectée (paillettes + bandeau de vœux) via un cache module (un seul
// appel réseau par chargement de l'appli). Un changement d'admin est pris en compte au rechargement.
let cache = null;

export function useFete() {
  const [fete, setFete] = useState({ active: false, message: '' });
  useEffect(() => {
    if (!cache) cache = client.get('/public/login-ticker').then(r => r.data).catch(() => ({}));
    let on = true;
    cache.then(d => {
      if (!on) return;
      const active = Array.isArray(d?.accents) && d.accents.includes('fete');
      setFete({ active, message: d?.feteMessage || '' });
    });
    return () => { on = false; };
  }, []);
  return fete;
}
