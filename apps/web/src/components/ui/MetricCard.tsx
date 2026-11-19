import { motion } from 'framer-motion';

interface MetricCardProps {
  title: string;
  value: string;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  icon: string;
  delay?: number;
}

export function MetricCard({ title, value, trend, icon, delay = 0 }: MetricCardProps) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5 }}
      className="glass-panel neon-border p-6 rounded-3xl flex flex-col transition-all duration-300 group hover:-translate-y-1 hover:shadow-[0_10px_40px_-10px_rgba(0,255,194,0.15)]"
    >
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-primary/10 rounded-2xl text-primary neon-border shadow-[0_0_15px_rgba(32,201,151,0.2)]">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={icon} />
          </svg>
        </div>
        
        {trend && (
          <div className={`flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-full neon-border shadow-[0_0_10px_rgba(0,0,0,0.5)] ${
            trend.isPositive ? 'text-primary bg-primary/10 shadow-[0_0_15px_rgba(32,201,151,0.15)]' : 'text-red-400 bg-red-400/10 shadow-[0_0_15px_rgba(248,113,113,0.15)]'
          }`}>
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d={trend.isPositive ? "M5 15l7-7 7 7" : "M19 9l-7 7-7-7"} />
            </svg>
            {trend.value}
          </div>
        )}
      </div>
      
      <div>
        <p className="text-text-secondary text-sm font-medium mb-1">{title}</p>
        <h3 className="text-3xl font-heading font-semibold tracking-tight">{value}</h3>
      </div>
    </motion.div>
  );
}
