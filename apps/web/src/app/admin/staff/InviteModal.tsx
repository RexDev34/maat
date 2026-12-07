"use client";

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Role } from '@/lib/rbac';
import { createInviteCode } from '@/lib/staff';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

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
  const { t, language } = useTranslation();
  const { showAlert } = useAlertModal();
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
      await showAlert({
        type: 'error',
        message: t('common.error')
      });
    }
    setLoading(false);
  };

  const handleCopy = async () => {
    if (inviteCode) {
      const inviteUrl = `${window.location.origin}/join`;
      const targetBusinessName =
        ownerBranches?.find(b => b.businessId === selectedBranch)?.businessName ||
        businessName ||
        'nuestro equipo';

      const copyText = language === 'en'
        ? `Join our team at ${targetBusinessName}!\n\n1. Open this link to sign in or register with your email:\n${inviteUrl}\n\n2. Enter your confirmation code (single use):\n${inviteCode}`
        : `¡Únete a nuestro equipo en ${targetBusinessName}!\n\n1. Abre este enlace para iniciar sesión o registrarte con tu correo:\n${inviteUrl}\n\n2. Ingresa tu código de confirmación (un solo uso):\n${inviteCode}`;

      await navigator.clipboard.writeText(copyText);
      await showAlert({
        type: 'success',
        message: t('staff.codeCopied')
      });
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
            className="relative bg-card glass-panel border border-white/10 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl max-h-[90dvh] overflow-y-auto custom-scrollbar"
          >
            <button onClick={onClose} className="absolute top-5 right-5 sm:top-6 sm:right-6 text-text-secondary hover:text-foreground transition-colors cursor-pointer">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h2 className="text-xl sm:text-2xl font-bold font-heading mb-6 pr-8">{t('staff.inviteModalTitle')}</h2>

            {!inviteCode ? (
              <div className="space-y-6">
                <p className="text-sm text-text-secondary">
                  {t('staff.inviteModalDesc')}
                </p>

                {ownerBranches && ownerBranches.length > 1 && (
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-2">{t('staff.selectBranch')}</label>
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
                  <label className="block text-sm font-medium text-text-secondary mb-2">{t('staff.selectRole')}</label>
                  <CustomSelect 
                    value={role} 
                    onChange={(val) => setRole(val as Role)}
                    disabled={userRole !== 'OWNER'}
                    options={[
                      { value: 'CASHIER', label: t('staff.roleCashierDesc') },
                      { value: 'MANAGER', label: t('staff.roleManagerDesc') },
                      { value: 'ADMIN', label: t('staff.roleAdminDesc') }
                    ]}
                  />
                  {userRole !== 'OWNER' && (
                    <p className="text-xs text-text-secondary mt-1">{t('staff.ownerOnlyRoleNotice')}</p>
                  )}
                </div>

                <button 
                  onClick={handleGenerate}
                  disabled={loading}
                  className="w-full bg-primary text-background font-bold py-3 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50"
                >
                  {loading ? t('staff.generating') : t('staff.generateInviteCode')}
                </button>
              </div>
            ) : (
              <div className="space-y-6 text-center">
                <p className="text-sm text-text-secondary">
                  {t('staff.inviteCodeCreated')}
                </p>
                
                <div className="bg-input/50 border border-primary/30 rounded-xl p-6 relative group overflow-hidden">
                  <div className="absolute inset-0 bg-primary/5 group-hover:bg-primary/10 transition-colors"></div>
                  <h3 className="text-4xl font-bold text-primary tracking-widest relative z-10">{inviteCode}</h3>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                  <button 
                    onClick={handleCopy}
                    className="flex-1 bg-white/10 text-foreground font-semibold py-3 rounded-xl hover:bg-white/20 transition-all"
                  >
                    {t('staff.copyClipboard')}
                  </button>
                  <button 
                    onClick={() => {
                      setInviteCode(null);
                      onClose();
                    }}
                    className="flex-1 bg-primary text-background font-bold py-3 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all"
                  >
                    {t('common.done')}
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
      resourceName="staff" 
    />
    </>
  );
}
