import { useEffect, useMemo, useState } from 'react';
import { useFete } from '../hooks/useFete';

// Paillettes de fin d'année, déclenchées UNE SEULE FOIS par session (après connexion / rechargement),
// sur toute l'appli, pendant quelques secondes, puis arrêtées. Purement décoratif et NON bloquant
// (pointer-events:none). Ne s'affiche que si l'habillage de fête est actif (accent « fete »).
// Se fige sous « animations réduites » (voir CSS).
const SESSION_KEY = 'ccg-fete-burst-done';
const DURATION_MS = 8500;

const PK = ['#F5B301', '#3FA34D', '#2563EB', '#17A2A0', '#8E44AD', '#E4442F', '#F39C12'];

export default function FeteBurst() {
  const { active } = useFete();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!active) return undefined;
    let done = false;
    try { done = sessionStorage.getItem(SESSION_KEY) === '1'; } catch { /* stockage indispo */ }
    if (done) return undefined;
    try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* stockage indispo */ }
    setShow(true);
    const id = setTimeout(() => setShow(false), DURATION_MS);
    return () => clearTimeout(id);
  }, [active]);

  const pieces = useMemo(() => Array.from({ length: 42 }, (_, i) => ({
    left: ((i * 23.7) % 100).toFixed(1),
    s: 5 + (i % 4) * 2,
    col: PK[i % PK.length],
    op: (0.45 + (i % 4) * 0.12).toFixed(2),
    dur: 7 + (i % 7),
    delay: -(i % 12),
  })), []);

  if (!show) return null;
  return (
    <div className="fete-burst" aria-hidden="true">
      {pieces.map((g, i) => (
        <span key={i} className="glit"
          style={{ left: `${g.left}%`, width: g.s, height: g.s, background: g.col, opacity: g.op,
            boxShadow: `0 0 5px ${g.col}`, animationDuration: `${g.dur}s`, animationDelay: `${g.delay}s` }} />
      ))}
    </div>
  );
}
