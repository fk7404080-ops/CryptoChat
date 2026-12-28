import React, { useEffect, useRef } from 'react';
import { makeLiquid } from '../lib/liquid';

export const LiquidPanel: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    if (!c.clientWidth) return;
    c.width = c.clientWidth;
    c.height = c.clientHeight;
    const draw = makeLiquid(c);
    if (!draw) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const loop = (now: number) => {
      draw({ t: now / 2500, w: c.width / 2 - 24, h: c.height / 2 - 40, r: 48, wobble: 4, dim: 0.25, unit: 1 });
      if (!still) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
};
