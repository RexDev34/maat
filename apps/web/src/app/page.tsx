"use client";

import Link from 'next/link';
import { motion } from 'framer-motion';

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
  return (
    <div className="h-screen w-full bg-background text-foreground font-sans selection:bg-primary/30 flex flex-col overflow-hidden">
      
      {/* Top Navigation - Solid & Boundary */}
      <nav className="h-[60px] shrink-0 w-full bg-background border-b border-border/40 z-50 flex items-center justify-center relative shadow-md">
        <div className="w-full flex items-center justify-between px-6 max-w-7xl mx-auto">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-2"
          >
            {/* Using standard img for auto-width aspect ratio based on height */}
            <img src="/logo-full.png" alt="MAAT Logo" className="h-[36px] w-auto object-contain" />
          </motion.div>
          
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="hidden md:flex items-center gap-8 text-sm font-medium text-text-secondary"
          >
            <Link href="#home" className="hover:text-primary transition-colors">Home</Link>
            <Link href="#features" className="hover:text-primary transition-colors">Features</Link>
            <Link href="#pricing" className="hover:text-primary transition-colors">Pricing</Link>
            <Link href="#about" className="hover:text-primary transition-colors">About</Link>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-4"
          >
            <Link href="/login" className="text-sm font-medium text-text-secondary hover:text-primary transition-colors">
              Log in
            </Link>
            <Link href="/register" className="neon-border bg-card/50 text-primary px-4 py-1.5 rounded-full text-sm font-medium hover:scale-105 active:scale-95 transition-all">
              Start Free
            </Link>
          </motion.div>
        </div>
      </nav>

      {/* Scrollable Container (Below Navbar) */}
      <div className="flex-1 overflow-y-auto snap-y snap-mandatory scroll-smooth w-full relative">
        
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
              <motion.div variants={fadeInUp} className="inline-flex items-center gap-2 px-3 py-1.5 mb-4 lg:mb-6 neon-border rounded-full bg-background/50 backdrop-blur-md">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <span className="text-primary text-xs font-semibold tracking-widest uppercase">The Future of Trading POS</span>
              </motion.div>
              
              <motion.h1 variants={fadeInUp} className="text-4xl lg:text-6xl font-heading font-semibold leading-[1.1] mb-4 lg:mb-6 tracking-tight">
                The adaptative <br/>
                core for your <span className="neon-text text-primary italic">store.</span>
              </motion.h1>
              
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg mb-6 lg:mb-10 max-w-lg leading-relaxed font-light">
                Manage inventory, process sales, and leverage AI insights from one elegant, minimalist platform. Built to scale with you.
              </motion.p>
              
              <motion.div variants={fadeInUp} className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
                <Link href="/register" className="neon-border bg-card text-foreground px-6 py-3 rounded-full text-sm lg:text-base font-medium text-center hover:bg-primary/10 hover:-translate-y-0.5 transition-all duration-300">
                  Get Started Now
                </Link>
                <button className="group flex items-center justify-center gap-2 border border-white/10 text-foreground px-6 py-3 rounded-full text-sm lg:text-base font-medium hover:bg-white/5 transition-all duration-300">
                  View Demo
                  <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                </button>
              </motion.div>
            </motion.div>
            
            {/* Abstract Graphic Element - Adjusted Height */}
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
              
              {/* Abstract charts styling */}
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
        <section id="features" className="min-h-full snap-start shrink-0 flex items-center justify-center py-10 relative overflow-hidden">
          <div className="absolute top-[10%] right-[10%] w-[20vw] h-[20vw] bg-secondary/10 rounded-full blur-[100px] pointer-events-none"></div>
          
          <div className="max-w-7xl mx-auto px-6 w-full z-10">
            <motion.div 
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              variants={staggerContainer}
              className="text-center mb-10 lg:mb-16"
            >
              <motion.h2 variants={fadeInUp} className="text-3xl lg:text-4xl font-heading font-semibold tracking-tight mb-3 lg:mb-4">One intelligent platform</motion.h2>
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg max-w-2xl mx-auto font-light">
                Everything you need to run your business with precision, wrapped in an interface you'll love using every day.
              </motion.p>
            </motion.div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <FeatureCard 
                title="Precision Inventory"
                desc="Track stock levels in real-time. Generate QR codes, get low stock alerts, and manage variants with zero friction."
                delay={0.1}
              />
              <FeatureCard 
                title="Fluid POS"
                desc="Process sales quickly and securely. Works offline and syncs automatically when connection is restored."
                delay={0.2}
              />
              <FeatureCard 
                title="AI Insights"
                desc="Let our AI analyze your sales trends, suggest restocking quantities, and even help with customer inquiries."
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
              <motion.h2 variants={fadeInUp} className="text-3xl lg:text-4xl font-heading font-semibold tracking-tight mb-3 lg:mb-4">Plans that scale with you</motion.h2>
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg max-w-xl mx-auto font-light">
                Start for free, upgrade when you need more power. Transparent pricing for modern businesses.
              </motion.p>
            </motion.div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 max-w-5xl mx-auto">
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-8 flex flex-col transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(0,255,194,0.15)]"
              >
                <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 text-text-secondary group-hover:text-primary transition-colors">Starter</h3>
                <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6">For new businesses.</p>
                <div className="mb-6 lg:mb-8"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">$199</span><span className="text-text-secondary">/mo</span></div>
                
                <ul className="space-y-3 lg:space-y-4 mb-8 flex-1">
                  <PricingFeature text="Basic Inventory" />
                  <PricingFeature text="Point of Sale (POS)" />
                  <PricingFeature text="Basic Analytics" />
                  <PricingFeature text="Up to 2 Staff Members" />
                </ul>
                <Link href="/register?plan=starter" className="w-full py-3 lg:py-4 rounded-full neon-border bg-background/50 text-center text-sm lg:text-base font-medium hover:bg-primary/10 hover:text-primary transition-all">Start Free Trial</Link>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.2, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-8 relative flex flex-col md:-translate-y-4 transition-all duration-300 group hover:-translate-y-5 hover:shadow-[0_10px_40px_-10px_rgba(0,255,194,0.15)]"
              >
                <div className="absolute -top-3 lg:-top-4 left-1/2 -translate-x-1/2 neon-border bg-background text-primary px-3 py-1 rounded-full text-[10px] lg:text-xs font-bold uppercase tracking-widest z-10">Recommended</div>
                <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 text-primary neon-text">Pro</h3>
                <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6">For growing operations.</p>
                <div className="mb-6 lg:mb-8"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">$549</span><span className="text-text-secondary">/mo</span></div>
                
                <ul className="space-y-3 lg:space-y-4 mb-8 flex-1">
                  <PricingFeature text="Everything in Starter" active />
                  <PricingFeature text="Advanced Analytics" active />
                  <PricingFeature text="AI Assistant Features" active />
                  <PricingFeature text="Up to 10 Staff Members" active />
                </ul>
                <Link href="/register?plan=pro" className="w-full py-3 lg:py-4 rounded-full neon-border bg-primary/10 text-primary text-center text-sm lg:text-base font-medium hover:bg-primary/20 transition-all">Go Pro</Link>
              </motion.div>

              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.3, duration: 0.6 }}
                className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-8 flex flex-col transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(0,255,194,0.15)]"
              >
                <h3 className="text-xl lg:text-2xl font-heading font-semibold mb-2 text-text-secondary group-hover:text-primary transition-colors">Enterprise</h3>
                <p className="text-text-secondary/60 text-sm mb-4 lg:mb-6">For large scale.</p>
                <div className="mb-6 lg:mb-8"><span className="text-4xl lg:text-5xl font-bold tracking-tighter text-foreground">$1199</span><span className="text-text-secondary">/mo</span></div>
                
                <ul className="space-y-3 lg:space-y-4 mb-8 flex-1">
                  <PricingFeature text="Everything in Pro" />
                  <PricingFeature text="Unlimited Locations" />
                  <PricingFeature text="Unlimited Staff" />
                  <PricingFeature text="Dedicated Support" />
                </ul>
                <button className="w-full py-3 lg:py-4 rounded-full neon-border bg-background/50 text-center text-sm lg:text-base font-medium hover:bg-primary/10 hover:text-primary transition-all">Contact Sales</button>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Footer Section */}
        <section className="min-h-full snap-start shrink-0 flex flex-col justify-between pt-16 relative overflow-hidden">
          <div className="flex-1 flex flex-col justify-center items-center py-10">
            <motion.div 
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true }}
              variants={staggerContainer}
              className="max-w-2xl mx-auto px-6 text-center"
            >
              <motion.h2 variants={fadeInUp} className="text-3xl lg:text-5xl font-heading font-semibold tracking-tight mb-6 lg:mb-8">Ready for absolute control?</motion.h2>
              <motion.p variants={fadeInUp} className="text-text-secondary text-base lg:text-lg mb-8 lg:mb-10 font-light">Join the modern businesses using MAAT to streamline operations and accelerate growth.</motion.p>
              <motion.div variants={fadeInUp}>
                <Link href="/register" className="inline-block neon-border bg-primary/10 text-primary px-8 lg:px-10 py-3 lg:py-4 rounded-full text-sm lg:text-base font-medium hover:scale-105 active:scale-95 hover:bg-primary/20 transition-all">
                  Start your free trial
                </Link>
              </motion.div>
            </motion.div>
          </div>

          <footer className="border-t border-border/40 py-12 lg:py-16 text-sm w-full bg-background/50 backdrop-blur-md">
            <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between gap-12 lg:gap-20">
              <div className="flex flex-col max-w-sm">
                <img src="/logo-full.png" alt="MAAT Logo" className="h-[30px] lg:h-[40px] w-auto object-contain mb-4 lg:mb-6 self-start" />
                <p className="text-text-secondary/80 font-light leading-relaxed text-xs lg:text-sm">
                  The intelligence layer for modern businesses.<br/>
                  Designed for those who demand precision<br/>
                  and digitalized automation.
                </p>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-3 gap-8 lg:gap-16 w-full md:w-auto">
                <div className="flex flex-col gap-4">
                  <h4 className="text-primary font-medium mb-1">Platform</h4>
                  <ul className="flex flex-col gap-3 text-text-secondary/80 font-light text-xs lg:text-sm">
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>Inventory System</li>
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>POS Terminal</li>
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>IA Forecasting</li>
                  </ul>
                </div>
                
                <div className="flex flex-col gap-4">
                  <h4 className="text-primary font-medium mb-1">Company</h4>
                  <ul className="flex flex-col gap-3 text-text-secondary/80 font-light text-xs lg:text-sm">
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>About Us</li>
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>Privacy Policy</li>
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>Terms of Service</li>
                  </ul>
                </div>
                
                <div className="flex flex-col gap-4 col-span-2 md:col-span-1">
                  <h4 className="text-primary font-medium mb-1">Contact</h4>
                  <ul className="flex flex-col gap-3 text-text-secondary/80 font-light text-xs lg:text-sm">
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>support@maat.com</li>
                    <li className="flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>Tijuana, Baja California, Mx</li>
                  </ul>
                </div>
              </div>
            </div>
          </footer>
        </section>

      </div>
    </div>
  );
}

function FeatureCard({ title, desc, delay }: { title: string, desc: string, delay: number }) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ delay, duration: 0.6 }}
      className="glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 lg:p-8 transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(0,255,194,0.15)]"
    >
      <div className="w-10 h-10 lg:w-12 lg:h-12 bg-card border border-white/10 rounded-full flex items-center justify-center mb-4 lg:mb-6 group-hover:scale-110 group-hover:border-primary/50 transition-all duration-300">
        <svg className="w-4 h-4 lg:w-5 lg:h-5 text-primary group-hover:neon-text" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 13l4 4L19 7" /></svg>
      </div>
      <h3 className="text-lg lg:text-xl font-heading font-semibold mb-2 lg:mb-3 tracking-tight group-hover:text-primary transition-colors">{title}</h3>
      <p className="text-text-secondary text-xs lg:text-sm leading-relaxed font-light">{desc}</p>
    </motion.div>
  );
}

function PricingFeature({ text, active = false }: { text: string, active?: boolean }) {
  return (
    <li className={`flex items-center gap-3 text-xs lg:text-sm font-light ${active ? 'text-foreground' : 'text-text-secondary'}`}>
      <svg className={`w-4 h-4 lg:w-5 lg:h-5 flex-shrink-0 ${active ? 'text-primary' : 'text-primary/40'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
      <span>{text}</span>
    </li>
  );
}
