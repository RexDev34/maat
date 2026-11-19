"use client";

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Role } from '@/lib/rbac';
import { createInviteCode } from '@/lib/staff';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import { CustomSelect } from '@/components/ui/CustomSelect';

interface InviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  createdBy: string;
  ownerBranches?: {businessId: string, businessName: string}[];
  userRole?: Role;
}

export default function InviteModal({ isOpen, onClose, businessId, businessName, createdBy, ownerBranches, userRole }: InviteModalProps) {
  const [role, setRole] = useState<Role>('CASHIER');
  const [selectedBranch, setSelectedBranch] = useState(businessId);
  const [loading, setLoading] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [isLimitReached, setIsLimitReached] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const branchName = ownerBranches?.find(b => b.businessId === selectedBranch)?.businessName || businessName;
      
      const hasPermission = await canCreate(selectedBranch, 'staff');
      if (!hasPermission) {
        setIsLimitReached(true);
        setLoading(false);
        return;
      }

      const code = await createInviteCode(selectedBranch, branchName, role, createdBy);
      setInviteCode(code);
    } catch (error) {
      console.error("Error creating invite code", error);
      alert("Failed to generate invite code.");
    }
    setLoading(false);
  };

  const handleCopy = () => {
    if (inviteCode) {
      navigator.clipboard.writeText(`Join my team on MAAT!\nUse invite code: ${inviteCode}\nSign up at: ${window.location.origin}/join`);
      alert("Invite code copied to clipboard!");
    }
  };

  return (
    <>
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            className="absolute inset-0 bg-background/80 backdrop-blur-sm"
            onClick={onClose}
          />
          
          <motion.div 
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            className="relative bg-card glass-panel border border-white/10 rounded-3xl p-8 max-w-md w-full shadow-2xl"
          >
            <button onClick={onClose} className="absolute top-6 right-6 text-text-secondary hover:text-foreground transition-colors">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h2 className="text-2xl font-bold font-heading mb-6">Invite Staff</h2>

            {!inviteCode ? (
              <div className="space-y-6">
                <p className="text-sm text-text-secondary">
                  Generate a temporary invite code for a new staff member. They will need to sign up at <strong className="text-foreground">/join</strong> and enter this code.
                </p>

                {ownerBranches && ownerBranches.length > 1 && (
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-2">Select Branch</label>
                    <CustomSelect 
                      value={selectedBranch} 
                      onChange={setSelectedBranch}
                      options={ownerBranches.map(branch => ({
                        value: branch.businessId,
                        label: branch.businessName
                      }))}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Select Role</label>
                  <CustomSelect 
                    value={role} 
                    onChange={(val) => setRole(val as Role)}
                    disabled={userRole !== 'OWNER'}
                    options={[
                      { value: 'CASHIER', label: 'Cashier (Can only use POS)' },
                      { value: 'MANAGER', label: 'Manager (Can manage inventory and POS)' },
                      { value: 'ADMIN', label: 'Admin (Full access except billing)' }
                    ]}
                  />
                  {userRole !== 'OWNER' && (
                    <p className="text-xs text-text-secondary mt-1">Only the owner can set roles for new staff members.</p>
                  )}
                </div>

                <button 
                  onClick={handleGenerate}
                  disabled={loading}
                  className="w-full bg-primary text-background font-bold py-3 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50"
                >
                  {loading ? 'Generating...' : 'Generate Invite Code'}
                </button>
              </div>
            ) : (
              <div className="space-y-6 text-center">
                <p className="text-sm text-text-secondary">
                  Share this code with your new team member. It expires in 24 hours.
                </p>
                
                <div className="bg-input/50 border border-primary/30 rounded-xl p-6 relative group overflow-hidden">
                  <div className="absolute inset-0 bg-primary/5 group-hover:bg-primary/10 transition-colors"></div>
                  <h3 className="text-4xl font-bold text-primary tracking-widest relative z-10">{inviteCode}</h3>
                </div>

                <div className="flex gap-4">
                  <button 
                    onClick={handleCopy}
                    className="flex-1 bg-white/10 text-foreground font-semibold py-3 rounded-xl hover:bg-white/20 transition-all"
                  >
                    Copy to Clipboard
                  </button>
                  <button 
                    onClick={() => {
                      setInviteCode(null);
                      onClose();
                    }}
                    className="flex-1 bg-primary text-background font-bold py-3 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    
    <LimitReachedModal 
      isOpen={isLimitReached} 
      onClose={() => setIsLimitReached(false)} 
      resourceName="empleados" 
    />
    </>
  );
}
