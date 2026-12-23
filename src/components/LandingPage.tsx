'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowRight, ShieldCheck, ChevronLeft, ChevronRight,
  CheckCircle2, HardHat, Upload, Clock, Play,
} from 'lucide-react';
import { BRAND_LOGO_URL } from '@/utils/brand';
import PlanRises from './PlanRises';
import SiteFooter from './SiteFooter';

/* Scroll-reveal */
function useRevealOnScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) { setVisible(true); obs.unobserve(entries[0].target); } },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}

const Reveal: React.FC<{ children: React.ReactNode; delay?: number; className?: string; instant?: boolean }> = ({ children, delay = 0, className = '', instant = false }) => {
  const { ref, visible } = useRevealOnScroll();
  // instant: the opening screen shows its words straight away, before any script has loaded
  if (instant) return <div className={className}>{children}</div>;
  return (
    <div ref={ref} className={className} style={{ opacity: visible ? 1 : 0, transform: visible ? 'translateY(0)' : 'translateY(20px)', transition: `opacity 0.5s ease-out ${delay}ms, transform 0.5s ease-out ${delay}ms` }}>
      {children}
    </div>
  );
};

/* Click-to-play video component */
const ClickToPlayVideo: React.FC<{ src: string; poster: string; className?: string; label?: string }> = ({ src, poster, className = '', label }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const handlePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) {
      v.pause();
      setPlaying(false);
    } else {
      v.play();
      setPlaying(true);
    }
  };

  return (
    <div className={`relative cursor-pointer group ${className}`} onClick={handlePlay}>
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        preload="none"
        poster={poster}
        className="w-full h-full object-cover rounded-xl"
        onEnded={() => setPlaying(false)}
      >
        <source src={src} type="video/mp4" />
      </video>
      {/* Play button overlay */}
      {!playing && (
        <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-black/30 group-hover:bg-black/40 transition-colors">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-white/90 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
            <Play className="w-6 h-6 md:w-7 md:h-7 text-gray-800 ml-1" fill="currentColor" />
          </div>
          {label && <span className="mt-2 text-xs font-semibold text-white/90 bg-black/40 px-3 py-1 rounded-full backdrop-blur-sm">{label}</span>}
        </div>
      )}
    </div>
  );
};

interface HeroCardData { icon: React.ReactNode; title: string; subtitle: string; desc: string; onClick: () => void; }
interface FeatureItem { icon: React.ReactNode; value: string; label: string; }
interface ShowcaseItem { title: string; src: string; category: string; }
interface HowStep { icon: React.ReactNode; title: string; desc: string; }
interface TabDataItem { label: string; items: string[]; }

interface LandingPageProps {
  heroCards: HeroCardData[];
  featureItems: FeatureItem[];
  showcaseItems: ShowcaseItem[];
  howSteps: HowStep[];
  tabData: TabDataItem[];
  brandGreen: string;
  brandAccent: string;
  onUploadClick: () => void;
  onRoomDesignClick: () => void;
  onGetStarted: () => void;
  onDashboardClick: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  heroCards, featureItems, showcaseItems, howSteps, tabData,
  brandGreen: BRAND, brandAccent: ACCENT,
  onUploadClick, onRoomDesignClick, onGetStarted, onDashboardClick,
}) => {
  const heroRef = useRef<HTMLDivElement>(null);
  const [heroVisible, setHeroVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  // "Start designing" opens a chooser for the five entry flows (order matches heroCards in page.tsx).
  const [chooserOpen, setChooserOpen] = useState(false);
  const [chooserPick, setChooserPick] = useState<number | null>(null);
  const CHOOSER: { label: string; desc: string }[] = [
    { label: 'Design a home', desc: 'New house or flat' },
    { label: 'Design interiors', desc: 'Furnish an existing space' },
    { label: 'Design an office', desc: 'Offices and business floors' },
    { label: 'Design a room', desc: 'One room at a time' },
    { label: 'Upload a drawing', desc: 'Start from your own plan' },
  ];
  const closeChooser = () => { setChooserOpen(false); setChooserPick(null); };
  const continueChooser = () => {
    if (chooserPick === null) return;
    const target = heroCards[chooserPick];
    closeChooser();
    target?.onClick();
  };
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeTab, setActiveTab] = useState(0);

  /* Total carousel items = showcase images + 1 interior video */
  const totalSlides = showcaseItems.length + 1;

  // The bottom bar hides while the hero or any in-page "Design my home" button is on screen, so two identical buttons never stack.
  useEffect(() => {
    const seen = new Set<Element>();
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
      setHeroVisible(seen.size > 0);
    }, { threshold: 0 });
    if (heroRef.current) obs.observe(heroRef.current);
    document.querySelectorAll('[data-cta]').forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const scrollToIndex = (i: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const card = el.children[i] as HTMLElement | undefined;
    if (card) el.scrollTo({ left: card.offsetLeft - 24, behavior: 'smooth' });
    setActiveSlide(i);
  };

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const cardWidth = el.scrollWidth / totalSlides;
    setActiveSlide(Math.max(0, Math.min(totalSlides - 1, Math.round(el.scrollLeft / cardWidth))));
  };

  return (
    <div className="min-h-screen text-gray-900 antialiased bg-white flex flex-col">
      {chooserOpen && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4" onClick={closeChooser}>
          <div role="dialog" aria-modal="true" aria-labelledby="chooser-title" className="bg-white rounded-2xl w-full max-w-lg p-5 md:p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="chooser-title" className="text-xl font-bold text-gray-900">What would you like to design?</h2>
            <p className="text-sm text-gray-500 mb-4">Pick one. You can change it later.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CHOOSER.map((opt, idx) => {
                const hc = heroCards[idx];
                if (!hc) return null;
                const picked = chooserPick === idx;
                return (
                  <button key={opt.label} onClick={() => setChooserPick(idx)}
                    className={`text-left rounded-xl border-2 p-3.5 transition-colors ${idx === 4 ? 'sm:col-span-2' : ''} ${picked ? 'bg-gray-50' : 'bg-white hover:bg-gray-50'}`}
                    style={{ borderColor: picked ? BRAND : '#e5e7eb' }}>
                    <span className="flex items-center gap-2 text-sm font-bold text-gray-900" style={{ color: picked ? BRAND : undefined }}>{hc.icon}{opt.label}</span>
                    <span className="block text-xs text-gray-500 mt-1">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between mt-5">
              <button onClick={closeChooser} className="text-sm font-semibold px-3 py-2" style={{ color: BRAND }}>← Back</button>
              <button onClick={continueChooser} disabled={chooserPick === null}
                className="text-sm font-bold px-5 py-2.5 rounded-lg text-white disabled:opacity-40" style={{ backgroundColor: BRAND }}>Continue</button>
            </div>
          </div>
        </div>
      )}
      {/* HEADER */}
      <header className="sticky top-0 z-50 backdrop-blur-md bg-white/90 border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-5 md:px-10 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={BRAND_LOGO_URL} alt="neevv" className="h-8" />
            <div className="h-6 w-px bg-gray-200 hidden 2xl:block" />
            <span className="text-xs tracking-wide uppercase hidden 2xl:inline whitespace-nowrap" style={{ color: BRAND }}>
              Architecture • Structure • MEP • Interiors
            </span>
          </div>
          <div className="flex items-center gap-4">
            <nav className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-gray-500 whitespace-nowrap">
              <a href="#showcase" className="hover:text-gray-900 transition-colors">Showcase</a>
              <a href="#how-it-works" className="hover:text-gray-900 transition-colors">How it works</a>
              <a href="#deliverables" className="hover:text-gray-900 transition-colors">What you get</a>
              <a href="/blog" className="hover:text-gray-900 transition-colors">Blog</a>
            </nav>
            <button aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="md:hidden h-10 w-10 flex items-center justify-center rounded-lg border border-gray-200 text-gray-700">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
            </button>
            <button onClick={onDashboardClick} className="whitespace-nowrap text-sm font-semibold px-3 sm:px-4 py-2 rounded-lg border transition-all hover:-translate-y-0.5" style={{ borderColor: BRAND, color: BRAND, background: 'transparent' }}>
              My Projects
            </button>
            {/* on phones the bottom bar carries the main action; keep the header to one line */}
            <button onClick={onGetStarted} className="hidden sm:inline-flex whitespace-nowrap text-sm font-semibold px-5 py-2 rounded-lg text-white shadow-sm hover:shadow-md transition-all hover:-translate-y-0.5" style={{ backgroundColor: BRAND }}>
              Design my home — free
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-[60] bg-white md:hidden flex flex-col" role="dialog" aria-label="Menu">
          <div className="h-14 px-5 flex items-center justify-between border-b border-gray-100">
            <img src={BRAND_LOGO_URL} alt="neevv" className="h-8" />
            <button aria-label="Close menu" onClick={() => setMenuOpen(false)} className="h-10 w-10 flex items-center justify-center rounded-lg border border-gray-200 text-gray-700 text-xl leading-none">×</button>
          </div>
          <nav className="flex-1 overflow-y-auto px-5 py-4 text-lg font-medium text-gray-900">
            {[['#showcase', 'Showcase'], ['#how-it-works', 'How it works'], ['#deliverables', 'What you get'], ['/blog', 'Blog']].map(([href, label]) => (
              <a key={label} href={href} onClick={() => setMenuOpen(false)} className="block py-4 border-b border-gray-100">{label}</a>
            ))}
            <button onClick={() => { setMenuOpen(false); onDashboardClick(); }} className="block w-full text-left py-4 border-b border-gray-100">My Projects</button>
          </nav>
          <div className="p-5 border-t border-gray-100">
            <button onClick={() => { setMenuOpen(false); onGetStarted(); }} className="w-full py-3.5 rounded-lg text-sm font-bold text-white" style={{ backgroundColor: BRAND }}>Design my home — free</button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* HERO */}
        <section ref={heroRef} className="relative overflow-hidden md:min-h-[680px] flex flex-col md:flex-row md:items-center bg-white">
          {/* House image — right side only on desktop, behind text on mobile */}
          <div className="absolute inset-0" aria-hidden="true">
            <img src="/hero-poster.jpg" alt="" className="absolute right-0 top-0 h-full w-[65%] object-cover object-center hidden md:block" />

            {/* Desktop: white fade from left over image */}
            <div className="hidden md:block absolute inset-0" style={{ background: 'linear-gradient(90deg, #ffffff 38%, rgba(255,255,255,0.95) 45%, rgba(255,255,255,0.7) 55%, rgba(255,255,255,0.15) 70%, transparent 85%)' }} />
          </div>
          {/* phones: the house sits above the words, clear and uncovered */}
          <img src="/hero-poster.jpg" alt="A new two-storey home at dusk" className="md:hidden w-full h-56 object-cover object-center" />
          <div className="relative z-10 w-full max-w-7xl mx-auto px-5 md:px-10 py-8 md:py-24">
            <div className="max-w-2xl">
              <Reveal instant>
                <p className="inline-block mb-3 md:mb-5 text-xs md:text-sm font-bold tracking-[0.18em] uppercase" style={{ color: ACCENT }}>FREE WHILE WE ARE IN BETA</p>
              </Reveal>
              <Reveal instant delay={60}>
                <h1 className="text-4xl md:text-6xl lg:text-7xl font-black text-gray-950 leading-[1.02] tracking-[-0.04em]">
                  See the home your family will live in. Today.
                </h1>
              </Reveal>
              <Reveal instant delay={110}>
                <p className="mt-6 max-w-xl text-base md:text-lg text-gray-700 leading-relaxed">
                  Tell us your plot size and what you need. Preview your home in 3D, review the preliminary drawings with a licensed professional, and use the material list to discuss your builder’s quote.
                </p>
              </Reveal>
              <Reveal instant delay={160}>
                <div className="mt-8 flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <button data-cta onClick={onGetStarted} className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-sm font-bold text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all" style={{ backgroundColor: BRAND }}>
                    Design my home — free <ArrowRight className="w-4 h-4" />
                  </button>
                  <a href="#showcase" className="inline-flex items-center justify-center px-6 py-3.5 rounded-lg text-sm font-bold text-gray-800 border border-gray-800 hover:bg-gray-900 hover:text-white transition-colors">
                    See real drawings first
                  </a>
                </div>
                <p className="mt-4 text-xs md:text-sm text-gray-500">About 15 minutes. No card. Works from anywhere for any plot in India.</p>
              </Reveal>
            </div>
            <Reveal instant delay={260} className="hidden md:block absolute right-5 bottom-10 md:right-12 md:bottom-14">
              <div className="rotate-[-3deg] rounded-xl bg-white px-5 py-4 shadow-2xl border border-gray-100 max-w-[220px]">
                <div className="text-3xl font-black text-gray-950">Today</div>
                <p className="mt-1 text-xs leading-relaxed text-gray-500">Not four months, and not ₹2-5L of fees</p>
              </div>
            </Reveal>
          </div>
        </section>

        <PlanRises accent={BRAND} />

        {/* STATS STRIP */}
        <section className="py-8 md:py-10 bg-[#1a1a1a]">
          <div className="max-w-7xl mx-auto px-5 md:px-10 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-7 md:gap-8">
            {[
              { value: '21+ drawings', label: 'Plans, structure, electrical, plumbing' },
              { value: '3D before you build', label: 'Walk it before a brick is laid' },
              { value: 'Indicative cost range', label: 'Compare assumptions with local quotes' },
              { value: 'NBC-guided & Vastu', label: 'Checked against NBC 2016 guidance, with Vastu in mind — for professional review' },
            ].map((item, i) => (
              <Reveal key={item.value} delay={i * 50}>
                <div className="text-left md:text-center">
                  <div className="text-base md:text-lg font-extrabold text-white">{item.value}</div>
                  <div className="mt-1 text-xs leading-relaxed text-gray-400">{item.label}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* HERO CARDS */}
        <section className="py-10 md:py-14 bg-white">
          <div className="max-w-6xl mx-auto px-5 md:px-10">
            {/* TOP ROW — primary offerings */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              {heroCards.slice(0, 2).map((c, i) => (
                <Reveal key={c.title} delay={i * 80} className="h-full">
                  <button onClick={i === 0 ? () => setChooserOpen(true) : c.onClick} className="group w-full text-left rounded-2xl p-6 md:p-7 flex flex-col h-full bg-white border border-gray-200 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl hover:border-gray-300">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: i === 0 ? `${ACCENT}15` : `${BRAND}12`, color: i === 0 ? ACCENT : BRAND }}>{c.icon}</div>
                      <div><h3 className="text-lg font-bold text-gray-900">{c.title}</h3><p className="text-xs text-gray-400">{c.subtitle}</p></div>
                    </div>
                    <p className="text-sm text-gray-600 leading-relaxed flex-1">{c.desc}</p>
                    <div className="mt-5 flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold group-hover:gap-3 transition-all" style={{ color: i === 0 ? ACCENT : BRAND }}>{i === 0 ? 'Start designing' : 'Get started'} <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" /></span>
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: `${BRAND}10`, color: BRAND }}>Free in beta</span>
                    </div>
                  </button>
                </Reveal>
              ))}
            </div>
            {/* BOTTOM ROW — secondary offerings */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {heroCards.slice(2, 5).map((c, i) => (
                <Reveal key={c.title} delay={(i + 2) * 80} className="h-full">
                  <button onClick={c.onClick} className="group w-full text-left rounded-2xl p-5 flex flex-col h-full bg-white border border-gray-200 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl hover:border-gray-300">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${BRAND}12`, color: BRAND }}>{c.icon}</div>
                      <div><h3 className="text-sm font-bold text-gray-900">{c.title}</h3><p className="text-[11px] text-gray-400">{c.subtitle}</p></div>
                    </div>
                    <p className="text-xs text-gray-600 leading-relaxed flex-1">{c.desc}</p>
                    <div className="mt-4 flex items-center">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold group-hover:gap-2.5 transition-all" style={{ color: BRAND }}>Get started <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" /></span>
                    </div>
                  </button>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* TRUST BANNER */}
        <section className="py-10 md:py-12" style={{ backgroundColor: '#f9faf9' }}>
          <div className="max-w-5xl mx-auto px-5 md:px-10">
            <Reveal>
              <div className="rounded-2xl overflow-hidden border border-gray-200 shadow-sm">
                <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${BRAND}, ${ACCENT})` }} />
                <div className="p-6 md:p-8 flex flex-col md:flex-row items-center gap-6 md:gap-10 bg-white">
                  <div className="flex items-center gap-5 flex-shrink-0">
                    <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl flex items-center justify-center shadow-md" style={{ backgroundColor: BRAND }}>
                      <HardHat className="w-8 h-8 md:w-10 md:h-10 text-white" />
                    </div>
                    <div>
                      <div className="text-4xl md:text-5xl font-black text-gray-900 leading-none">25<span style={{ color: ACCENT }}>+</span></div>
                      <div className="text-sm font-bold uppercase tracking-wider text-gray-500 mt-1">Years of Trust</div>
                    </div>
                  </div>
                  <div className="hidden md:block w-px h-20 bg-gray-200" />
                  <div className="block md:hidden w-full h-px bg-gray-200" />
                  <div className="flex-1 text-center md:text-left">
                    <h3 className="text-lg md:text-xl font-bold text-gray-900 mb-2">Built by industry veterans, not just engineers</h3>
                    <p className="text-sm text-gray-600 leading-relaxed">
                      Built by a construction professional with <strong>25+ years of hands-on experience in construction and building materials</strong>.
                      Our experience covers administrative buildings, retail stores, interior fit-outs, private interiors and renovations. We&apos;ve been on construction sites, managed projects, sourced materials, and supervised contractors.
                      neevv isn&apos;t just another tech tool — it&apos;s built by people who understand what your contractor needs, because we&apos;ve stood where they stand.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center md:justify-start gap-3">
                      {['Construction Management', 'Building Materials', 'Project Supervision', 'NBC Compliance'].map(tag => (
                        <span key={tag} className="text-[11px] font-semibold px-3 py-1 rounded-full border" style={{ borderColor: `${BRAND}30`, color: BRAND, backgroundColor: `${BRAND}06` }}>{tag}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* SHOWCASE */}
        <section id="showcase" className="scroll-mt-16 py-14 md:py-18 bg-white">
          <div className="max-w-6xl mx-auto px-5 md:px-10">
            <Reveal>
              <div className="text-center mb-8">
                <h2 className="text-2xl md:text-4xl font-extrabold text-gray-900 tracking-tight">See what you can create</h2>
                <p className="mt-2 text-gray-500 text-sm md:text-base">Sample drawings from an actual 30×40 ft plot</p>
              </div>
            </Reveal>
            <Reveal delay={80}>
              <div className="relative">
                <div ref={scrollerRef} onScroll={handleScroll} className="flex gap-4 overflow-x-auto pb-4 snap-x snap-mandatory scroll-smooth" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                  {showcaseItems.map((item) => (
                    <div key={item.title} className="snap-center flex-shrink-0 w-[280px] md:w-[300px]">
                      <div className="relative rounded-xl overflow-hidden border border-gray-200 shadow-sm bg-white aspect-[4/3] transition-all duration-300 hover:shadow-lg">
                        <img src={item.src} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                        <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 backdrop-blur-sm text-gray-600 border border-gray-200/50">{item.category}</span>
                      </div>
                      <p className="mt-2.5 text-center text-sm font-semibold text-gray-800">{item.title}</p>
                    </div>
                  ))}
                  {/* Interior video as last carousel item */}
                  <div className="snap-center flex-shrink-0 w-[280px] md:w-[300px]">
                    <ClickToPlayVideo
                      src="/interior-timelapse.mp4"
                      poster="/interior-poster.jpg"
                      className="aspect-[4/3] border border-gray-200 shadow-sm hover:shadow-lg transition-all duration-300"
                      label="Interior transformation"
                    />
                    <p className="mt-2.5 text-center text-sm font-semibold text-gray-800">Interior Transformation</p>
                  </div>
                </div>
                <button aria-label="Previous" onClick={() => scrollToIndex(Math.max(0, activeSlide - 1))} className="hidden md:flex absolute -left-4 top-[40%] -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-md border border-gray-200 items-center justify-center hover:shadow-lg">
                  <ChevronLeft className="w-4 h-4" style={{ color: BRAND }} />
                </button>
                <button aria-label="Next" onClick={() => scrollToIndex(Math.min(totalSlides - 1, activeSlide + 1))} className="hidden md:flex absolute -right-4 top-[40%] -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-md border border-gray-200 items-center justify-center hover:shadow-lg">
                  <ChevronRight className="w-4 h-4" style={{ color: BRAND }} />
                </button>
              </div>
            </Reveal>
            <div className="mt-3 flex items-center justify-center gap-1.5">
              {[...showcaseItems.map(item => item.title), 'Interior Video'].map((label, i) => (
                <button key={label} aria-label={`Go to ${label}`} onClick={() => scrollToIndex(i)} className="h-2 rounded-full transition-all box-content border-y-[12px] border-x-[6px] border-transparent bg-clip-padding" style={{ width: activeSlide === i ? '20px' : '8px', backgroundColor: activeSlide === i ? BRAND : '#d1d5db' }} />
              ))}
            </div>
            <Reveal delay={120}><p className="mt-4 text-center text-[11px] text-gray-400">All drawings above are AI-generated samples • Actual project drawings include programmatic data overlays</p></Reveal>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="scroll-mt-16 py-14 md:py-18" style={{ backgroundColor: '#f9faf9' }}>
          <div className="max-w-5xl mx-auto px-5 md:px-10">
            <Reveal><div className="text-center mb-10"><h2 className="text-2xl md:text-4xl font-extrabold text-gray-900 tracking-tight">How it works</h2><p className="mt-2 text-gray-500 text-sm md:text-base">Four simple steps. That&apos;s it.</p></div></Reveal>
            <div className="hidden md:grid grid-cols-4 gap-3">
              {howSteps.map((s, i) => (
                <Reveal key={s.title} delay={i * 80}>
                  <div className="relative bg-white rounded-2xl p-5 border border-gray-100 text-center h-full shadow-sm">
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full flex items-center justify-center text-white font-bold text-xs shadow" style={{ backgroundColor: ACCENT }}>{i + 1}</div>
                    <div className="w-11 h-11 rounded-full flex items-center justify-center mx-auto mt-2 mb-3" style={{ backgroundColor: `${BRAND}12`, color: BRAND }}>{s.icon}</div>
                    <h3 className="text-sm font-bold text-gray-900 mb-1">{s.title}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">{s.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <div className="flex md:hidden flex-col gap-3">
              {howSteps.map((s, i) => (
                <Reveal key={s.title} delay={i * 60}>
                  <div className="flex items-start gap-4 bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
                    <div className="relative flex-shrink-0">
                      <div className="w-11 h-11 rounded-full flex items-center justify-center" style={{ backgroundColor: `${BRAND}12`, color: BRAND }}>{s.icon}</div>
                      <div className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white font-bold text-[10px] shadow" style={{ backgroundColor: ACCENT }}>{i + 1}</div>
                    </div>
                    <div><h3 className="text-sm font-bold text-gray-900 mb-0.5">{s.title}</h3><p className="text-xs text-gray-500 leading-relaxed">{s.desc}</p></div>
                  </div>
                </Reveal>
              ))}
            </div>
            <Reveal delay={350}>
              <div className="mt-8 flex justify-center">
                <button data-cta onClick={onGetStarted} className="inline-flex items-center gap-2 text-sm font-semibold px-6 py-3 rounded-lg text-white shadow-sm hover:shadow-md transition-all hover:-translate-y-0.5" style={{ backgroundColor: BRAND }}>
                  Design my home — free <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </Reveal>
          </div>
        </section>

        {/* DELIVERABLES */}
        <section id="deliverables" className="scroll-mt-16 py-14 md:py-18 bg-white">
          <div className="max-w-4xl mx-auto px-5 md:px-10">
            <Reveal><div className="text-center mb-8"><h2 className="text-2xl md:text-4xl font-extrabold text-gray-900 tracking-tight">Preliminary documents for professional review</h2><p className="mt-2 text-gray-500 text-sm md:text-base">21+ coordinated drawings from one locked layout</p></div></Reveal>
            <Reveal delay={60}>
              <div className="flex justify-center gap-2 mb-6 overflow-x-auto">
                {tabData.map((tab, i) => (
                  <button key={tab.label} onClick={() => setActiveTab(i)} className="text-sm font-semibold px-4 py-2 rounded-full whitespace-nowrap transition-all" style={activeTab === i ? { backgroundColor: BRAND, color: '#fff' } : { backgroundColor: '#f9faf9', color: BRAND, border: '1px solid #e5e7eb' }}>
                    {tab.label}
                  </button>
                ))}
              </div>
            </Reveal>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {tabData[activeTab].items.map((item) => (
                <div key={item} className="flex items-center gap-3 rounded-xl p-3.5 border border-gray-200 bg-[#f9faf9]">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" style={{ color: BRAND }} />
                  <span className="text-sm font-medium text-gray-800">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* WHY TRUST */}
        <section className="py-14 md:py-18" style={{ backgroundColor: '#f9faf9' }}>
          <div className="max-w-4xl mx-auto px-5 md:px-10">
            <Reveal><div className="text-center mb-10"><h2 className="text-2xl md:text-4xl font-extrabold text-gray-900 tracking-tight">Your designs, engineered for accuracy</h2><p className="mt-2 text-gray-500 text-sm md:text-base">Computed values for preliminary review; verify all assumptions locally</p></div></Reveal>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
              {[
                { title: 'Engineered precision', desc: 'Programmatic overlays stamp all computed values — FSI, setbacks, areas. AI draws, code calculates.' },
                { title: 'NBC 2016 & IS standards', desc: 'Preliminary setbacks and coverage checks follow NBC 2016 guidance; local rules and professional review still apply.' },
                { title: 'Locked layout consistency', desc: 'Pick one plan — all 21+ drawings, elevations, and BOQ follow it exactly. No drift.' },
              ].map((item, i) => (
                <Reveal key={item.title} delay={i * 80}>
                  <div className="rounded-xl p-5 border border-gray-200 bg-white h-full shadow-sm">
                    <ShieldCheck className="w-5 h-5 mb-3" style={{ color: BRAND }} />
                    <h3 className="text-sm font-bold text-gray-900 mb-1.5">{item.title}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">{item.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <Reveal delay={280}>
              <div className="rounded-xl border-2 border-dashed p-4 text-center flex items-center justify-center gap-2 max-w-2xl mx-auto" style={{ borderColor: `${ACCENT}40` }}>
                <Clock className="w-4 h-4 flex-shrink-0" style={{ color: ACCENT }} />
                <p className="text-xs tracking-wider" style={{ color: '#999' }}>
                  Preliminary design for professional review
                </p>
              </div>
            </Reveal>
            <Reveal delay={350}>
              <div className="mt-8 flex flex-col items-center gap-3">
                <button data-cta onClick={onGetStarted} className="inline-flex items-center gap-2 text-sm font-bold px-7 py-3.5 rounded-lg shadow-md hover:shadow-lg transition-all hover:-translate-y-0.5 text-white" style={{ backgroundColor: BRAND }}>
                  Design Your Dream Home — Free <ArrowRight className="w-4 h-4" />
                </button>
                <p className="text-xs text-gray-400">Free while in beta • Sign in to save your work</p>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <SiteFooter />

      {/* STICKY MOBILE CTA */}
      <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden transition-transform duration-300" style={{ transform: heroVisible ? 'translateY(100%)' : 'translateY(0)' }}>
        <div className="backdrop-blur-md bg-white/90 border-t border-gray-200 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          <button onClick={onGetStarted} className="w-full flex items-center justify-center gap-2 text-sm font-bold py-3 rounded-lg text-white shadow-sm" style={{ backgroundColor: BRAND }}>
            Design my home — free <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
