'use client';

import React, { useEffect, useRef, useState } from 'react';

/**
 * The signature moment: as the page scrolls, a flat floor plan tilts and its walls rise into a 3D house.
 * Pure CSS 3D (stacked wall outlines), so it costs nothing to run. Stays flat for visitors who prefer less motion.
 */
const LAYERS = 30;

const Walls: React.FC<{ stroke: string; sw: number }> = ({ stroke, sw }) => (
  <svg viewBox="0 0 300 400" className="absolute inset-0 w-full h-full" fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="square">
    <rect x="10" y="10" width="280" height="380" />
    <path d="M10 150H170M170 10V150M170 150V240M170 240H290M10 240H110M110 240V390M200 240V390M200 320H290" />
  </svg>
);

export default function PlanRises({ accent = '#4f6f52' }: { accent?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [p, setP] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setP(Math.min(1, Math.max(0, span > 0 ? -r.top / span : 0)));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  const t = reduced ? 1 : p;
  const ease = t * t * (3 - 2 * t);
  const gap = ease * 1.7;
  return (
    <section ref={ref} className="relative bg-[#faf8f4]" style={{ height: reduced ? 'auto' : '220vh' }} aria-label="Your plan rising into a 3D home">
      <div className={reduced ? 'py-16' : 'sticky top-14 h-[calc(100vh-3.5rem)]'}>
        <div className="max-w-6xl mx-auto h-full px-5 md:px-10 grid md:grid-cols-2 items-center gap-6">
          <div className="pt-8 md:pt-0">
            <p className="text-xs font-bold tracking-[0.18em] uppercase" style={{ color: accent }}>From plan to home</p>
            <h2 className="mt-3 text-3xl md:text-5xl font-extrabold leading-[1.05] text-gray-950">
              {ease < 0.5 ? 'Your plan, on paper.' : 'Now walk through it.'}
            </h2>
            <p className="mt-4 text-gray-600 md:text-lg max-w-md">
              Give us your plot. We draw the plan, then lift it into a 3D home you can turn around and walk through, before a single brick is laid.
            </p>
          </div>
          <div className="relative flex items-center justify-center h-[48vh] md:h-[70vh]" style={{ perspective: '1100px' }}>
            <div
              className="relative"
              style={{
                width: 'min(62vw, 300px)', aspectRatio: '3 / 4', transformStyle: 'preserve-3d',
                transform: `rotateX(${ease * 58}deg) rotateZ(${-ease * 38}deg) scale(${1 - ease * 0.08})`,
                transition: reduced ? undefined : 'transform 0.08s linear',
              }}
            >
              <div className="absolute inset-0 rounded-sm" style={{ background: '#efe8da', boxShadow: `0 ${ease * 40}px ${ease * 60}px rgba(0,0,0,${0.08 + ease * 0.12})` }} />
              {Array.from({ length: LAYERS }).map((_, i) => (
                <div key={i} className="absolute inset-0" style={{ transform: `translateZ(${i * gap}px)`, opacity: i === LAYERS - 1 ? 1 : 0.55 + (i / LAYERS) * 0.4 }}>
                  <Walls stroke={i === LAYERS - 1 ? accent : '#3b3b3b'} sw={i === LAYERS - 1 ? 5 : 4} />
                </div>
              ))}
              {/* room names on the flat plan, fading as the house rises */}
              <div className="absolute inset-0 text-[10px] font-semibold text-gray-500" style={{ opacity: 1 - ease * 1.6, transform: 'translateZ(1px)' }}>
                <span className="absolute left-[10%] top-[18%]">Living</span><span className="absolute left-[64%] top-[8%]">Bed 1</span>
                <span className="absolute left-[64%] top-[48%]">Kitchen</span><span className="absolute left-[12%] top-[70%]">Bed 2</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
