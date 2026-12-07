"use client";

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';
import { LanguageToggle } from '@/components/layout/LanguageToggle';

type LandingSection = 'home' | 'features' | 'pricing' | 'about';

const fadeInUp = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] as any } }
};

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1
    }
  }
};

export default function LandingPage() {
  const { t } = useTranslation();
  const [activeSection, setActiveSection] = useState<LandingSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lockedTargetRef = useRef<LandingSection | null>(null);
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navItems: Array<{ id: LandingSection; label: string }> = [
    { id: 'home', label: t('landing.home') },
    { id: 'features', label: t('landing.features') },
    { id: 'pricing', label: t('landing.pricing') },
    { id: 'about', label: t('landing.about') },
  ];

  const handleNavClick = (section: LandingSection) => {
    lockedTargetRef.current = section;
    if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    lockTimerRef.current = setTimeout(() => {
      lockedTargetRef.current = null;
    }, 1000);

    setActiveSection(section);
    setMobileMenuOpen(false);
    const el = document.getElementById(section);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root) return;

    const releaseLockOnManualScroll = () => {
      if (lockedTargetRef.current) {
        lockedTargetRef.current = null;
        if (lockTimerRef.current) {
          clearTimeout(lockTimerRef.current);
          lockTimerRef.current = null;
        }
      }
    };

    root.addEventListener('wheel', releaseLockOnManualScroll, { passive: true });
    root.addEventListener('touchstart', releaseLockOnManualScroll, { passive: true });

    const sectionIds: LandingSection[] = ['home', 'features', 'pricing', 'about'];
    const observer = new IntersectionObserver(
      (entries) => {
        const lockedTarget = lockedTargetRef.current;
        if (lockedTarget) {
          const arrived = entries.some(
            (entry) =>
              entry.target.id === lockedTarget &&
              entry.isIntersecting &&
              entry.intersectionRatio >= 0.5
          );
          if (arrived) {
            lockedTargetRef.current = null;
            if (lockTimerRef.current) {
              clearTimeout(lockTimerRef.current);
              lockTimerRef.current = null;
            }
          }
          return;
        }

        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id as LandingSection);
        }
      },
      { root, threshold: [0.35, 0.6] }
    );

    sectionIds.forEach((id) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });

    return () => {
      observer.disconnect();
      root.removeEventListener('wheel', releaseLockOnManualScroll);
      root.removeEventListener('touchstart', releaseLockOnManualScroll);
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="fixed inset-0 h-[100dvh] w-full bg-background text-foreground font-sans selection:bg-primary/30 flex flex-col overflow-hidden">
      
      {/* Top Navigation - Glassmorphic, Responsive & Active-Highlighted */}
      <nav className="fixed top-0 inset-x-0 h-[64px] sm:h-[72px] w-full bg-background/80 backdrop-blur-2xl border-b border-white/10 z-50 flex items-center justify-center shadow-[0_4px_30px_rgba(0,0,0,0.25)]">
        {/* Specular top glow */}
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent pointer-events-none" />

        <div className="w-full flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center gap-3 px-4 sm:px-6 max-w-7xl mx-auto">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-2 shrink-0 lg:justify-self-start"
          >
            <button
              type="button"
              onClick={() => handleNavClick('home')}
              aria-label="MAAT Inicio"
              className="flex items-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
            >
              <img
                src="/logo-full.png"
                alt="MAAT Logo"
                className="w-[clamp(76px,calc(58px+4.5vw),128px)] h-auto max-h-[46px] object-contain transition-transform hover:scale-105"
              />
            </button>
          </motion.div>
          
          {/* Desktop Navigation Pills with Fixed Widths (no layout shift on language change) */}
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="hidden lg:flex items-center justify-center gap-1.5 text-sm font-medium lg:justify-self-center"
          >
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-[100px] h-9 px-2 inline-flex items-center justify-center text-center whitespace-nowrap shrink-0 rounded-xl transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isActive
                      ? 'bg-primary/15 text-primary border border-primary/40 font-semibold shadow-[0_0_16px_rgba(32,201,151,0.18)]'
                      : 'text-text-secondary border border-transparent hover:text-primary hover:bg-white/5'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </motion.div>

          {/* Desktop Right Actions with Fixed Widths (no layout shift on language change) */}
          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="hidden lg:flex items-center justify-end gap-2.5 shrink-0 lg:justify-self-end"
          >
            <LanguageToggle variant="pill" />

            <Link
              href="/login"
              className="w-[120px] h-9 px-2 inline-flex items-center justify-center text-center whitespace-nowrap shrink-0 text-sm font-medium text-text-secondary hover:text-primary hover:bg-white/5 rounded-xl transition-all"
            >
              {t('landing.login')}
            </Link>
            <Link
              href="/register"
              className="w-[152px] h-9 px-3 inline-flex items-center justify-center text-center whitespace-nowrap shrink-0 neon-border bg-card/60 text-primary rounded-full text-sm font-semibold hover:bg-primary/10 transition-all"
            >
              {t('landing.startFree')}
            </Link>
          </motion.div>

          {/* Mobile & Tablet Controls: Language + Custom Minimalist MAAT Hamburger */}
          <div className="flex lg:hidden items-center gap-2.5 shrink-0">
            <LanguageToggle variant="pill" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú de navegación'}
              aria-expanded={mobileMenuOpen}
              className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                mobileMenuOpen
                  ? 'bg-primary/15 border-primary/50 shadow-[0_0_18px_rgba(32,201,151,0.28)]'
                  : 'bg-white/[0.04] border-white/10 hover:border-primary/40 hover:bg-primary/10'
              }`}
            >
              {/* Custom Minimalist MAAT Asymmetric Bar Mark */}
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <motion.path
                  initial={false}
                  d="M 4 7 L 20 7"
                  animate={{
                    d: mobileMenuOpen ? "M 5 5 L 19 19" : "M 4 7 L 20 7",
                  }}
                  stroke="#20C997"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.path
                  initial={{ opacity: 0.9, x: 0 }}
                  d="M 8 12 L 20 12"
                  animate={{
                    opacity: mobileMenuOpen ? 0 : 0.9,
                    x: mobileMenuOpen ? 4 : 0,
                  }}
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  transition={{ duration: 0.18 }}
                />
                <motion.path
                  initial={false}
                  d="M 11 17 L 20 17"
                  animate={{
                    d: mobileMenuOpen ? "M 5 19 L 19 5" : "M 11 17 L 20 17",
                  }}
                  stroke="#20C997"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
            </button>
          </div>
        </div>
      </nav>

      <div className="h-[64px] sm:h-[72px] shrink-0" aria-hidden="true" />

      {/* Mobile Drawer Overlay & Slide-over Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 top-[64px] sm:top-[72px] bg-black/65 backdrop-blur-md z-40 lg:hidden"
            />
            <motion.aside
              initial={{ opacity: 0, x: '100%' }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="fixed top-[64px] sm:top-[72px] right-0 bottom-0 w-[min(85vw,320px)] bg-[#0A0E16]/95 backdrop-blur-2xl border-l border-white/10 shadow-[-12px_0_40px_rgba(0,0,0,0.65)] z-50 lg:hidden flex flex-col justify-between p-5"
            >
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-text-secondary/60 px-3 mb-2">
                  MAAT Platform
                </p>
                {navItems.map((item) => {
                  const isActive = activeSection === item.id;
                  return (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavClick(item.id);
                      }}
                      className={`w-full min-h-[46px] px-4 rounded-2xl flex items-center justify-between text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-primary/15 text-primary border border-primary/40 font-semibold shadow-[0_0_16px_rgba(32,201,151,0.18)]'
                          : 'text-text-secondary hover:text-foreground hover:bg-white/5 border border-transparent'
                      }`}
                    >
                      <span>{item.label}</span>
                      {isActive && <span className="w-2 h-2 rounded-full bg-primary shadow-[0_0_8px_rgba(32,201,151,0.8)]" />}
                    </a>
                  );
                })}
              </div>

              <div className="space-y-3 pt-5 border-t border-white/10">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full h-12 rounded-2xl border border-white/15 bg-white/[0.04] hover:bg-white/10 text-foreground font-medium text-sm flex items-center justify-center transition-all"
                >
                  {t('landing.login')}
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full h-12 rounded-2xl bg-primary text-[#0B0E14] font-bold text-sm flex items-center justify-center shadow-[0_0_24px_rgba(32,201,151,0.3)] hover:brightness-110 transition-all"
                >
                  {t('landing.startFree')}
                </Link>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Scrollable Container (Below Navbar) - Blurs cleanly when mobile menu is open */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain snap-y snap-mandatory scroll-smooth w-full relative transition-all duration-300 ${
          mobileMenuOpen ? 'blur-sm scale-[0.99] pointer-events-none select-none md:blur-none md:scale-100 md:pointer-events-auto' : ''
        }`}
      >
        
        {/* Hero Section */}
        <main id="home" className="min-h-full snap-start shrink-0 flex items-center justify-center relative overflow-hidden py-10">
          {/* Glow Backgrounds */}
          <div className="absolute top-[20%] left-[10%] w-[40vw] h-[40vw] bg-primary/10 rounded-full blur-[120px] pointer-events-none"></div>
          <div className="absolute bottom-[10%] right-[5%] w-[30vw] h-[30vw] bg-accent/10 rounded-full blur-[100px] pointer-events-none"></div>
          
          <div className="max-w-7xl mx-auto px-6 w-full z-10 grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16 items-center">
            <motion.div 
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="flex flex-col items-start"
            >
              <motion.div variants={fadeInUp} className="inline-flex items-center px-3.5 py-1.5 mb-4 lg:mb-6 neon-border rounded-full bg-background/50 backdrop-blur-md min-h-[32px]">
                <span className="text-primary text-xs font-semibold tracking-widest uppercase">{t('landing.badge')}</span>
              </motion.div>
              
              <motion.h1 variants={fadeInUp} className="text-4xl lg:text-6xl font-heading font-semibold leading-[1.1] mb-4 lg:mb-6 tracking-tight min-h-[110px] sm:min-h-[130px] lg:min-h-[150px] flex flex-col justify-center">
                <span>{t('landing.heroTitle1')}</span>
                <span>{t('landing.heroTitle2')} <span className="neon-text text-primary italic">{t('landing.heroTitleSpan')}</span></span>
              </motion.h1>
              
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg mb-6 lg:mb-10 max-w-lg leading-relaxed font-light min-h-[72px] sm:min-h-[84px] flex items-center">
                {t('landing.heroSubtitle')}
              </motion.p>
              
              <motion.div variants={fadeInUp} className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
                <Link href="/register" className="w-full sm:w-48 h-12 flex items-center justify-center text-center neon-border bg-card text-foreground px-6 rounded-full text-sm lg:text-base font-medium hover:bg-primary/10 hover:-translate-y-0.5 transition-all duration-300 truncate">
                  {t('landing.getStarted')}
                </Link>
                <button
                  type="button"
                  onClick={() => handleNavClick('features')}
                  className="group w-full sm:w-48 h-12 flex items-center justify-center gap-2 border border-white/10 text-foreground px-6 rounded-full text-sm lg:text-base font-medium hover:bg-white/5 transition-all duration-300 truncate cursor-pointer"
                >
                  <span className="truncate">{t('landing.viewDemo')}</span>
                  <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                </button>
              </motion.div>
            </motion.div>
            
            {/* Abstract Graphic Element */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, filter: "blur(10px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              transition={{ duration: 0.8, delay: 0.2, ease: "easeOut" }}
              className="relative w-full aspect-video lg:aspect-[4/3] glass-panel neon-border rounded-2xl lg:rounded-3xl overflow-hidden flex items-center justify-center group max-h-[45vh]"
            >
              <div className="absolute inset-0 bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="w-16 h-16 lg:w-20 lg:h-20 rounded-full neon-border bg-background/80 backdrop-blur-md flex items-center justify-center cursor-pointer hover:scale-110 transition-transform duration-300 z-10">
                <svg className="w-6 h-6 lg:w-8 lg:h-8 text-primary ml-1" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
              </div>
              
              <div className="absolute bottom-0 left-0 w-full h-1/2 flex items-end justify-between px-6 pb-6 gap-3 opacity-50">
                 {[40, 70, 45, 90, 60, 100, 80].map((h, i) => (
                   <motion.div 
                     key={i}
                     initial={{ height: 0 }}
                     animate={{ height: `${h}%` }}
                     transition={{ duration: 1, delay: 0.5 + i * 0.1 }}
                     className="w-full bg-gradient-to-t from-primary/40 to-transparent rounded-t-sm"
                   ></motion.div>
                 ))}
              </div>
            </motion.div>
          </div>
        </main>

        {/* Features Section */}
        <section id="features" className="min-h-full snap-start shrink-0 flex items-center justify-center py-12 lg:py-16 relative overflow-hidden">
          <div className="absolute top-[10%] right-[10%] w-[20vw] h-[20vw] bg-secondary/10 rounded-full blur-[100px] pointer-events-none"></div>
          
          <div className="max-w-7xl mx-auto px-6 w-full z-10">
            <motion.div 
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              variants={staggerContainer}
              className="text-center mb-10 lg:mb-12"
            >
              <motion.h2 variants={fadeInUp} className="text-3xl lg:text-4xl font-heading font-semibold tracking-tight mb-3 lg:mb-4 min-h-[40px] flex items-center justify-center">{t('landing.featuresTitle')}</motion.h2>
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg max-w-2xl mx-auto font-light min-h-[56px] flex items-center justify-center">
                {t('landing.featuresSubtitle')}
              </motion.p>
            </motion.div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <FeatureCard 
                badge={t('landing.feature1Badge')}
                title={t('landing.feature1Title')}
                desc={t('landing.feature1Desc')}
                icon={<PosIcon />}
                delay={0.05}
              />
              <FeatureCard 
                badge={t('landing.feature2Badge')}
                title={t('landing.feature2Title')}
                desc={t('landing.feature2Desc')}
                icon={<InventoryIcon />}
                delay={0.1}
              />
              <FeatureCard 
                badge={t('landing.feature3Badge')}
                title={t('landing.feature3Title')}
                desc={t('landing.feature3Desc')}
                icon={<ServiceOrdersIcon />}
                delay={0.15}
              />
              <FeatureCard 
                badge={t('landing.feature4Badge')}
                title={t('landing.feature4Title')}
                desc={t('landing.feature4Desc')}
                icon={<TrackingIcon />}
                delay={0.2}
              />
              <FeatureCard 
                badge={t('landing.feature5Badge')}
                title={t('landing.feature5Title')}
                desc={t('landing.feature5Desc')}
                icon={<AiChatIcon />}
                delay={0.25}
              />
              <FeatureCard 
                badge={t('landing.feature6Badge')}
                title={t('landing.feature6Title')}
                desc={t('landing.feature6Desc')}
                icon={<MetricsIcon />}
                delay={0.3}
              />
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="min-h-full snap-start shrink-0 flex items-center justify-center py-10 relative bg-card/20 border-y border-border/20 overflow-hidden">
          <div className="absolute bottom-[10%] left-[10%] w-[30vw] h-[30vw] bg-primary/5 rounded-full blur-[120px] pointer-events-none"></div>
          
          <div className="max-w-7xl mx-auto px-6 w-full z-10">
            <motion.div 
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={staggerContainer}
              className="text-center mb-10 lg:mb-16"
            >
              <motion.h2 variants={fadeInUp} className="text-3xl lg:text-4xl font-heading font-semibold tracking-tight mb-3 lg:mb-4 min-h-[40px] flex items-center justify-center">{t('landing.pricingTitle')}</motion.h2>
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg max-w-xl mx-auto font-light min-h-[56px] flex items-center justify-center">
                {t('landing.pricingSubtitle')}
              </motion.p>
            </motion.div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 lg:gap-6 max-w-7xl mx-auto items-stretch">
              {/* FREE PLAN */}
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.05, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-7 flex flex-col justify-between h-full min-h-[500px] lg:min-h-[540px] transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(34,197,94,0.15)]"
              >
                <div>
                  <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 min-h-[32px] flex items-center text-text-secondary group-hover:text-primary transition-colors">{t('landing.freeTitle')}</h3>
                  <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6 min-h-[44px] flex items-center">{t('landing.freeDesc')}</p>
                  <div className="mb-6 lg:mb-8 min-h-[52px] flex items-baseline"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">{t('landing.freePrice')}</span><span className="text-text-secondary text-sm ml-1">MXN{t('landing.mo')}</span></div>
                  
                  <ul className="space-y-3.5 mb-8">
                    <PricingFeature text={t('landing.freeF1')} />
                    <PricingFeature text={t('landing.freeF2')} />
                    <PricingFeature text={t('landing.freeF3')} />
                    <PricingFeature text={t('landing.freeF4')} />
                  </ul>
                </div>
                <Link href="/register?plan=free" className="w-full h-12 flex items-center justify-center text-center rounded-full neon-border bg-background/50 text-sm font-medium hover:bg-primary/10 hover:text-primary transition-all shrink-0">{t('landing.startFreePlan')}</Link>
              </motion.div>

              {/* STARTER PLAN */}
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.12, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-7 flex flex-col justify-between h-full min-h-[500px] lg:min-h-[540px] transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(34,197,94,0.15)]"
              >
                <div>
                  <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 min-h-[32px] flex items-center text-text-secondary group-hover:text-primary transition-colors">{t('landing.starterTitle')}</h3>
                  <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6 min-h-[44px] flex items-center">{t('landing.starterDesc')}</p>
                  <div className="mb-6 lg:mb-8 min-h-[52px] flex items-baseline"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">{t('landing.starterPrice')}</span><span className="text-text-secondary text-sm ml-1">MXN{t('landing.mo')}</span></div>
                  
                  <ul className="space-y-3.5 mb-8">
                    <PricingFeature text={t('landing.starterF1')} />
                    <PricingFeature text={t('landing.starterF2')} />
                    <PricingFeature text={t('landing.starterF3')} />
                    <PricingFeature text={t('landing.starterF4')} />
                  </ul>
                </div>
                <Link href="/register?plan=starter" className="w-full h-12 flex items-center justify-center text-center rounded-full neon-border bg-background/50 text-sm font-medium hover:bg-primary/10 hover:text-primary transition-all shrink-0">{t('landing.startTrial')}</Link>
              </motion.div>

              {/* PRO PLAN */}
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.2, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-7 relative flex flex-col justify-between h-full min-h-[500px] lg:min-h-[540px] xl:-translate-y-3 transition-all duration-300 group hover:-translate-y-4 hover:shadow-[0_10px_40px_-10px_rgba(34,197,94,0.2)]"
              >
                <div className="absolute -top-3 lg:-top-4 left-1/2 -translate-x-1/2 neon-border bg-background text-primary px-3 py-1 rounded-full text-[10px] lg:text-xs font-bold uppercase tracking-widest z-10 whitespace-nowrap">{t('landing.recommended')}</div>
                <div>
                  <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 min-h-[32px] flex items-center text-primary neon-text">{t('landing.proTitle')}</h3>
                  <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6 min-h-[44px] flex items-center">{t('landing.proDesc')}</p>
                  <div className="mb-6 lg:mb-8 min-h-[52px] flex items-baseline"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">{t('landing.proPrice')}</span><span className="text-text-secondary text-sm ml-1">MXN{t('landing.mo')}</span></div>
                  
                  <ul className="space-y-3.5 mb-8">
                    <PricingFeature text={t('landing.proF1')} active />
                    <PricingFeature text={t('landing.proF2')} active />
                    <PricingFeature text={t('landing.proF3')} active />
                    <PricingFeature text={t('landing.proF4')} active />
                  </ul>
                </div>
                <Link href="/register?plan=pro" className="w-full h-12 flex items-center justify-center text-center rounded-full neon-border bg-primary/15 text-primary text-sm font-semibold hover:bg-primary/25 transition-all shrink-0">{t('landing.goPro')}</Link>
              </motion.div>

              {/* ENTERPRISE PLAN */}
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.28, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-7 flex flex-col justify-between h-full min-h-[500px] lg:min-h-[540px] transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(34,197,94,0.15)]"
              >
                <div>
                  <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 min-h-[32px] flex items-center text-text-secondary group-hover:text-primary transition-colors">{t('landing.enterpriseTitle')}</h3>
                  <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6 min-h-[44px] flex items-center">{t('landing.enterpriseDesc')}</p>
                  <div className="mb-6 lg:mb-8 min-h-[52px] flex items-baseline"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">{t('landing.enterprisePrice')}</span><span className="text-text-secondary text-sm ml-1">MXN{t('landing.mo')}</span></div>
                  
                  <ul className="space-y-3.5 mb-8">
                    <PricingFeature text={t('landing.entF1')} />
                    <PricingFeature text={t('landing.entF2')} />
                    <PricingFeature text={t('landing.entF3')} />
                    <PricingFeature text={t('landing.entF4')} />
                  </ul>
                </div>
                <Link href="/register?plan=enterprise" className="w-full h-12 flex items-center justify-center text-center rounded-full neon-border bg-background/50 text-sm font-medium hover:bg-primary/10 hover:text-primary transition-all shrink-0">{t('landing.contactSales')}</Link>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Footer / About Section */}
        <section id="about" className="min-h-full snap-start shrink-0 flex flex-col justify-between pt-16 relative overflow-hidden">
          <div className="flex-1 flex flex-col justify-center items-center py-10 lg:py-16 px-4 sm:px-6 w-full max-w-7xl mx-auto z-10">
            <motion.div 
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={staggerContainer}
              className="w-full relative overflow-hidden rounded-3xl lg:rounded-[36px] glass-panel neon-border p-8 sm:p-12 lg:p-16 text-center bg-gradient-to-b from-card/80 via-card/40 to-background/90"
            >
              {/* Subtle ambient glow inside card */}
              <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 bg-primary/10 rounded-full blur-[100px] pointer-events-none" />

              <motion.div variants={fadeInUp} className="inline-flex items-center px-3.5 py-1.5 mb-6 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-primary">
                <span className="tracking-widest uppercase">{t('landing.badge')}</span>
              </motion.div>

              <motion.h2 variants={fadeInUp} className="text-3xl sm:text-4xl lg:text-5xl font-heading font-bold tracking-tight mb-4 sm:mb-6 text-foreground max-w-3xl mx-auto leading-tight">
                {t('landing.ctaTitle')}
              </motion.h2>

              <motion.p variants={fadeInUp} className="text-text-secondary text-sm sm:text-base lg:text-lg mb-8 sm:mb-10 font-light max-w-2xl mx-auto leading-relaxed">
                {t('landing.ctaSubtitle')}
              </motion.p>

              <motion.div variants={fadeInUp} className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <Link href="/register" className="w-full sm:w-auto min-w-[200px] h-12 px-8 inline-flex items-center justify-center text-center rounded-full bg-primary text-black font-semibold text-sm sm:text-base shadow-[0_0_25px_rgba(0,255,194,0.3)] hover:shadow-[0_0_35px_rgba(0,255,194,0.5)] hover:scale-105 active:scale-95 transition-all">
                  {t('landing.ctaButton')}
                </Link>
                <Link href="/login" className="w-full sm:w-auto min-w-[180px] h-12 px-6 inline-flex items-center justify-center text-center rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-foreground font-medium text-sm sm:text-base transition-all hover:-translate-y-0.5">
                  {t('landing.ctaLogin')}
                </Link>
              </motion.div>
            </motion.div>
          </div>

          <footer className="relative border-t border-white/10 bg-[#070A0F]/95 backdrop-blur-2xl pt-14 pb-8 sm:pt-16 sm:pb-10 w-full overflow-hidden">
            {/* Top specular glow border */}
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent pointer-events-none" />

            <div className="max-w-7xl mx-auto px-6">
              {/* Main Footer Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 lg:gap-12 pb-12 border-b border-white/5">
                
                {/* Brand Identity Column (Spans 2 cols on desktop) */}
                <div className="lg:col-span-2 flex flex-col items-start pr-0 lg:pr-8">
                  <a
                    href="#home"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavClick('home');
                    }}
                    className="inline-block mb-4 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
                  >
                    <img 
                      src="/logo-full.png" 
                      alt="MAAT Logo" 
                      width={180}
                      height={120}
                      className="w-[90px] sm:w-[100px] md:w-[112px] lg:w-[124px] h-auto max-w-full object-contain transition-transform group-hover:scale-105" 
                    />
                  </a>

                  <p className="text-text-secondary text-xs sm:text-sm font-light leading-relaxed max-w-sm mb-6">
                    {t('landing.footerDesc')}
                  </p>

                  {/* Security Note */}
                  <div className="flex items-center gap-2 text-xs text-text-secondary/70 font-light">
                    <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                    <span>{t('landing.securityBadge')}</span>
                  </div>
                </div>

                {/* Column 2: Plataforma */}
                <div className="flex flex-col gap-3.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary font-heading">
                    {t('landing.platform')}
                  </h4>
                  <ul className="flex flex-col gap-2.5 text-xs sm:text-sm font-light text-text-secondary">
                    <li>
                      <Link href="#features" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fPos')}</span>
                      </Link>
                    </li>
                    <li>
                      <Link href="#features" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fInventory')}</span>
                      </Link>
                    </li>
                    <li>
                      <Link href="#features" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fOrders')}</span>
                      </Link>
                    </li>
                    <li>
                      <Link href="#features" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fTracking')}</span>
                      </Link>
                    </li>
                    <li>
                      <Link href="#features" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fAi')}</span>
                      </Link>
                    </li>
                    <li>
                      <Link href="#pricing" className="hover:text-primary transition-colors flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-primary/40" />
                        <span>{t('landing.fPricingLink')}</span>
                      </Link>
                    </li>
                  </ul>
                </div>

                {/* Column 3: Empresa y Legal */}
                <div className="flex flex-col gap-3.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary font-heading">
                    {t('landing.company')}
                  </h4>
                  <ul className="flex flex-col gap-2.5 text-xs sm:text-sm font-light text-text-secondary">
                    <li>
                      <Link href="#home" className="hover:text-primary transition-colors">
                        {t('landing.fAbout')}
                      </Link>
                    </li>
                    <li>
                      <Link href="/privacy" className="hover:text-primary transition-colors">
                        {t('landing.fPrivacy')}
                      </Link>
                    </li>
                    <li>
                      <Link href="/terms" className="hover:text-primary transition-colors">
                        {t('landing.fTerms')}
                      </Link>
                    </li>
                    <li>
                      <Link href="/login" className="hover:text-primary transition-colors">
                        {t('landing.fLoginLink')}
                      </Link>
                    </li>
                    <li>
                      <Link href="/register" className="hover:text-primary transition-colors">
                        {t('landing.fRegisterLink')}
                      </Link>
                    </li>
                  </ul>
                </div>

                {/* Column 4: Contacto & Asistencia */}
                <div className="flex flex-col gap-3.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary font-heading">
                    {t('landing.contact')}
                  </h4>
                  <div className="flex flex-col gap-3 text-xs sm:text-sm text-text-secondary font-light">
                    <a 
                      href="mailto:support@maat.com" 
                      className="group p-3 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-primary/30 hover:bg-white/[0.04] transition-all flex items-start gap-3"
                    >
                      <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-foreground text-xs group-hover:text-primary transition-colors truncate">support@maat.com</p>
                        <p className="text-[11px] text-text-secondary/70 truncate">{t('landing.supportEmailSubtitle')}</p>
                      </div>
                    </a>

                    <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/5 flex items-start gap-3">
                      <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 text-text-secondary flex items-center justify-center shrink-0">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-foreground text-xs truncate">{t('landing.locationCity')}</p>
                        <p className="text-[11px] text-text-secondary/70 truncate">{t('landing.locationSub')}</p>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Sub-Footer Bottom Bar */}
              <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-secondary/70">
                <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4 text-center sm:text-left">
                  <span>© {new Date().getFullYear()} MAAT Platform. {t('landing.allRightsReserved')}</span>
                  <span className="hidden sm:inline-block text-white/10">•</span>
                  <span className="text-[11px] text-text-secondary/50">{t('landing.craftedWith')}</span>
                </div>

                <div className="flex items-center gap-6">
                  <Link href="/privacy" className="hover:text-primary transition-colors">
                    {t('landing.fPrivacy')}
                  </Link>
                  <Link href="/terms" className="hover:text-primary transition-colors">
                    {t('landing.fTerms')}
                  </Link>
                  <Link href="#home" className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-text-secondary hover:text-primary transition-all" title="Volver arriba">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                    </svg>
                  </Link>
                </div>
              </div>

            </div>
          </footer>
        </section>

      </div>
    </div>
  );
}

function PosIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
  );
}

function InventoryIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </svg>
  );
}

function ServiceOrdersIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </svg>
  );
}

function TrackingIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2zM9 9h6m-6 4h4" />
    </svg>
  );
}

function AiChatIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
    </svg>
  );
}

function MetricsIcon() {
  return (
    <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 8v8m-4-5v5m-4-2v2m-2 4h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  );
}

function FeatureCard({ 
  badge,
  title, 
  desc, 
  icon,
  delay 
}: { 
  badge?: string;
  title: string; 
  desc: string; 
  icon: React.ReactNode;
  delay: number;
}) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ delay, duration: 0.5 }}
      className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-7 transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(34,197,94,0.15)] flex flex-col justify-between h-full min-h-[220px]"
    >
      <div>
        <div className="flex items-center justify-between mb-4 lg:mb-5">
          <div className="w-10 h-10 lg:w-11 lg:h-11 bg-card border border-white/10 rounded-xl flex items-center justify-center group-hover:scale-105 group-hover:border-primary/50 transition-all duration-300 shrink-0">
            {icon}
          </div>
          {badge && (
            <span className="text-[11px] font-medium tracking-wide text-primary/90 bg-primary/10 px-2.5 py-0.5 rounded-full border border-primary/20">
              {badge}
            </span>
          )}
        </div>
        <h3 className="text-lg lg:text-xl font-heading font-semibold mb-2 tracking-tight group-hover:text-primary transition-colors min-h-[28px] flex items-center">
          {title}
        </h3>
        <p className="text-text-secondary text-xs sm:text-sm leading-relaxed font-light">
          {desc}
        </p>
      </div>
    </motion.div>
  );
}

function PricingFeature({ text, active = false }: { text: string, active?: boolean }) {
  return (
    <li className={`flex items-start gap-2.5 text-xs lg:text-sm font-light min-h-[24px] leading-snug ${active ? 'text-foreground' : 'text-text-secondary'}`}>
      <svg className={`w-4 h-4 mt-0.5 flex-shrink-0 ${active ? 'text-primary' : 'text-primary/40'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
      <span>{text}</span>
    </li>
  );
}
