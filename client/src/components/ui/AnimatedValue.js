import { useState, useEffect, useRef } from 'react';

const AnimatedValue = ({ value, duration = 560 }) => {
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  const strMatch = !isNumber && typeof value === 'string'
    ? value.match(/^(-?\d+(?:\.\d+)?)(.*)$/)
    : null;

  const targetNum = isNumber ? value : (strMatch ? Number(strMatch[1]) : null);
  const suffix = isNumber ? '' : (strMatch ? strMatch[2] : '');
  const decimals = isNumber
    ? (Number.isInteger(value) ? 0 : (String(value).split('.')[1]?.length || 0))
    : (strMatch && strMatch[1].includes('.') ? strMatch[1].split('.')[1].length : 0);

  const [displayNum, setDisplayNum] = useState(targetNum ?? 0);
  const prevRef = useRef(0);

  useEffect(() => {
    if (targetNum === null || !Number.isFinite(targetNum)) return undefined;

    const prefersReduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || duration <= 0) {
      setDisplayNum(targetNum);
      prevRef.current = targetNum;
      return undefined;
    }

    const startVal = prevRef.current;
    const delta = targetNum - startVal;
    if (delta === 0) {
      setDisplayNum(targetNum);
      return undefined;
    }

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + delta * eased;
      setDisplayNum(current);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayNum(targetNum);
        prevRef.current = targetNum;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [targetNum, duration]);

  if (targetNum === null || !Number.isFinite(targetNum)) {
    return value ?? '—';
  }

  const formatted = decimals > 0
    ? Number(displayNum).toFixed(decimals)
    : Math.round(displayNum).toLocaleString();

  return `${formatted}${suffix}`;
};

export default AnimatedValue;
