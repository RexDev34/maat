"use client";

import { OverLimitBadge, overLimitReason } from '@/components/plan/OverLimitBadge';
import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getServices, deleteService, Service } from '@/lib/services';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import { AnimatePresence } from 'framer-motion';
import ServiceModal from '@/components/services/ServiceModal';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

export default function ServicesPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert, showConfirm } = useAlertModal();
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | undefined>(undefined);

  const router = useRouter();

  const fetchServices = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const data = await getServices(user.currentBusinessId);
      setServices(data);
    } catch (error) {
      console.error("Error fetching services:", error);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!user) return;
    if (!hasPermission(user.role as Role, 'MANAGE_SERVICES')) {
      router.push('/admin/pos');
      return;
    }
    fetchServices();
  }, [user, router]);

  const handleDelete = async (id: string) => {
    if (!user?.currentBusinessId) return;
    const confirmed = await showConfirm({
      message: t('services.confirmDelete'),
      isDestructive: true,
    });
    if (confirmed) {
      try {
        await deleteService(user.currentBusinessId, id);
        fetchServices();
      } catch (error) {
        console.error("Error deleting service:", error);
        await showAlert({
          type: 'error',
          message: t('common.error')
        });
      }
    }
  };

  const openAddModal = () => {
    setEditingService(undefined);
    setIsModalOpen(true);
  };

  const openEditModal = (service: Service) => {
    const readOnly = overLimitReason(service);
    if (readOnly) {
      void showAlert({ type: 'warning', message: readOnly });
      return;
    }
    setEditingService(service);
    setIsModalOpen(true);
  };

  const isExpired = (expiresAt?: Date | null) => {
    if (!expiresAt) return false;
    return new Date() > expiresAt;
  };

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">{t('services.title')}</h1>
          <p className="text-text-secondary mt-1">{t('services.subtitle')}</p>
        </div>
        <button 
          onClick={openAddModal}
          className="bg-primary text-background px-5 py-2.5 rounded-xl font-medium flex items-center gap-2 hover:bg-primary/90 transition-all shadow-[0_0_20px_rgba(32,201,151,0.2)]"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('services.addService')}
        </button>
      </div>

      {/* Services Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="text-text-secondary font-medium">{t('services.loadingServices')}</p>
        </div>
      ) : services.length === 0 ? (
        <div className="glass-panel rounded-2xl border border-white/5 p-12 text-center flex flex-col items-center justify-center relative overflow-hidden group">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
          <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mb-4 text-primary relative z-10">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-foreground mb-2 relative z-10">{t('services.noServicesTitle')}</h3>
          <p className="text-text-secondary mb-6 relative z-10">{t('services.noServicesDesc')}</p>
          <button 
            onClick={openAddModal}
            className="text-primary hover:text-primary/80 font-medium flex items-center gap-2 relative z-10 transition-colors"
          >
            {t('services.addFirstService')}
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {services.map((service) => {
            const expired = isExpired(service.expiresAt);
            return (
              <div 
                key={service.id} 
                className={`bg-card border border-white/5 rounded-2xl overflow-hidden hover:border-primary/30 transition-all flex flex-col group ${expired ? 'opacity-60 grayscale-[50%]' : ''}`}
              >
                {/* Image */}
                <div className="h-48 bg-white/5 relative flex-shrink-0">
                  {service.imageUrl ? (
                    <img src={service.imageUrl} alt={service.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/20">
                      <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                  )}
                  {expired && (
                    <div className="absolute top-3 left-3 bg-red-500/90 text-white text-xs font-bold px-2 py-1 rounded">
                      {t('services.expired')}
                    </div>
                  )}
                  <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-md px-3 py-1 rounded-full border border-white/10 text-secondary font-bold shadow-lg">
                    ${service.price.toFixed(2)}
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 flex flex-col flex-1">
                  <h3 className="text-xl font-semibold text-foreground mb-1 line-clamp-1">{service.name}</h3>
                  
                  {service.description ? (
                    <p className="text-sm text-text-secondary mb-4 line-clamp-2 flex-1">{service.description}</p>
                  ) : (
                    <div className="flex-1"></div>
                  )}

                  <div className="space-y-2 mt-2 pt-4 border-t border-white/5">
                    {service.duration && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-text-secondary">{t('services.duration')}</span>
                        <span className="text-foreground font-medium">{service.duration}</span>
                      </div>
                    )}
                    {service.estimatedDeliveryTime && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-text-secondary">{t('services.delivery')}</span>
                        <span className="text-foreground font-medium">{service.estimatedDeliveryTime}</span>
                      </div>
                    )}
                    {service.expiresAt && !expired && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-text-secondary">{t('services.validUntil')}</span>
                        <span className="text-primary font-medium">{service.expiresAt.toLocaleDateString(dateLocale)}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <OverLimitBadge record={service} />
                  <div className="flex gap-2 mt-5">
                    <button 
                      onClick={() => openEditModal(service)}
                      className="flex-1 bg-white/5 hover:bg-white/10 text-foreground py-2 rounded-xl transition-colors font-medium text-sm"
                    >
                      {t('services.edit')}
                    </button>
                    <button 
                      onClick={() => handleDelete(service.id!)}
                      className="p-2 bg-white/5 hover:bg-red-500/20 text-text-secondary hover:text-red-400 rounded-xl transition-colors"
                      title={t('services.delete')}
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <ServiceModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onSuccess={fetchServices}
            service={editingService}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
