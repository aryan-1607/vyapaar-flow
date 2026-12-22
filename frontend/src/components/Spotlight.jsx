import { useEffect, useState } from 'react';

export function Spotlight({ className = '', borderGlow = false, children }) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e) => setReducedMotion(e.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, []);

  const move = (e) => {
    if (reducedMotion) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`);
    e.currentTarget.style.setProperty('--spot-opacity', '1');
  };

  const leave = (e) => {
    if (reducedMotion) return;
    e.currentTarget.style.setProperty('--spot-opacity', '0');
  };

  const spotClass = borderGlow ? 'spot-card' : 'spot';
  return (
    <div onPointerMove={move} onPointerLeave={leave} className={`${spotClass} ${className}`}>
      {children}
    </div>
  );
}
