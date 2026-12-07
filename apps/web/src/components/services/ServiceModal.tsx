"use client";

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { addService, updateService, uploadServiceImage, Service } from '@/lib/services';
import { useAuth } from '@/components/auth/AuthProvider';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { DatePicker } from '@/components/ui/DatePicker';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';

interface ServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  service?: Service;
}

export default function ServiceModal({ isOpen, onClose, onSuccess, service }: ServiceModalProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { showAlert } = useAlertModal();
  
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [duration, setDuration] = useState('');
  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isPromo, setIsPromo] = useState(false);
  
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [isLimitReached, setIsLimitReached] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (service) {
      setName(service.name);
      setDescription(service.description);
      setPrice(service.price.toString());
      setDuration(service.duration || '');
      setEstimatedDeliveryTime(service.estimatedDeliveryTime || '');
      
      if (service.expiresAt) {
        const date = new Date(service.expiresAt);
        setExpiresAt(date.toISOString().split('T')[0]);
      } else {
        setExpiresAt('');
      }
      
      setIsPromo(service.isPromo || false);
      setImagePreview(service.imageUrl || '');
      setImageFile(null);
    } else {
      resetForm();
    }
  }, [service, isOpen]);

  const resetForm = () => {
    setName('');
    setDescription('');
    setPrice('');
    setDuration('');
    setEstimatedDeliveryTime('');
    setExpiresAt('');
    setIsPromo(false);
    setImageFile(null);
    setImagePreview('');
    setError('');
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        setError('Image size should be less than 5MB');
        return;
      }
      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId) return;
    
    if (!name || !price) {
      setError(t('services.namePriceRequired'));
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      let imageUrl = service?.imageUrl;

      if (imageFile) {
        imageUrl = await uploadServiceImage(user.currentBusinessId, imageFile);
      }

      const serviceData: any = {
        name,
        description,
        price: parseFloat(price),
        imageUrl: imageUrl || null,
        duration: duration || null,
        estimatedDeliveryTime: estimatedDeliveryTime || null,
        expiresAt: expiresAt ? new Date(expiresAt + 'T23:59:59') : null,
        isPromo
      };

      const isEditing = Boolean(service?.id);
      if (isEditing && service?.id) {
        await updateService(user.currentBusinessId, service.id, serviceData);
      } else {
        const hasPermission = await canCreate(user.currentBusinessId, 'services');
        if (!hasPermission) {
          setIsLimitReached(true);
          setIsSubmitting(false);
          return;
        }
        await addService(user.currentBusinessId, serviceData);
      }

      onSuccess();
      onClose();
      void showAlert({
        type: 'success',
        title: isEditing ? t('services.updateSuccessTitle') : t('services.createSuccessTitle'),
        message: isEditing
          ? t('services.updateSuccessMessage', { name: name.trim() })
          : t('services.createSuccessMessage', { name: name.trim() }),
        confirmText: t('common.accept'),
      });
    } catch (err: any) {
      console.error('Error saving service:', err);
      setError(err.message || 'Failed to save service');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-background/80 backdrop-blur-sm"
          onClick={!isSubmitting ? onClose : undefined}
        />
      
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-2xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between bg-card/80 backdrop-blur-md z-10 shrink-0">
          <h2 className="text-xl font-semibold text-foreground truncate min-w-0 pr-4">
            {service ? t('services.modalEditTitle') : t('services.modalAddTitle')}
          </h2>
          <button 
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label={t('common.close')}
            className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <ScrollIndicatorArea
          direction="vertical"
          className="flex-1 min-h-0"
          contentClassName="p-5 sm:p-6"
          fadeFromClass="from-[#101620]/90"
        >
          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-sm flex items-start gap-3">
              <svg className="w-5 h-5 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {error}
            </div>
          )}

          <form id="service-form" onSubmit={handleSubmit} className="space-y-6">
            {/* Image Upload */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('services.serviceImage')}</label>
              <div 
                onClick={() => fileInputRef.current?.click()}
                className={`
                  w-full h-40 rounded-xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden relative group
                  ${imagePreview ? 'border-primary/60 bg-primary/5' : 'border-primary/50 hover:border-primary bg-primary/[0.03] hover:bg-primary/[0.08] shadow-[0_0_15px_rgba(32,201,151,0.06)]'}
                `}
              >
                {imagePreview ? (
                  <>
                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <span className="text-white font-medium flex items-center gap-2">
                        <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        {t('pos.changePhoto')}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-center text-text-secondary group-hover:text-foreground transition-colors">
                    <svg className="w-8 h-8 mx-auto mb-2 text-primary/70 group-hover:text-primary transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <span className="text-sm font-medium block text-foreground group-hover:text-primary transition-colors">{t('services.uploadImagePrompt')}</span>
                    <span className="text-xs text-text-secondary/70">PNG, JPG up to 5MB</span>
                  </div>
                )}
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleImageChange} 
                  accept="image/*" 
                  className="hidden" 
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4 md:col-span-2">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('services.serviceName')}</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder={t('services.serviceNamePlaceholder')}
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('common.description')}</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detalles del servicio, alcance o garantía..."
                    rows={3}
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('services.servicePrice')}</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">$</span>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    required
                    min="0"
                    step="0.01"
                    className="w-full bg-input/50 border border-white/10 rounded-xl pl-8 pr-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('services.estimatedDuration')}</label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder={t('services.durationPlaceholder')}
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('services.deliveryTime')}</label>
                <input
                  type="text"
                  value={estimatedDeliveryTime}
                  onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
                  placeholder={t('services.deliveryPlaceholder')}
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2 min-h-[22px] flex items-center">{t('services.expirationDate')}</label>
                <DatePicker
                  value={expiresAt}
                  onChange={(val) => setExpiresAt(val)}
                  placeholder={t('services.expirationDate')}
                />
              </div>

              <div className="md:col-span-2 flex items-center justify-between gap-3 p-4 bg-white/5 border border-white/10 rounded-xl">
                <div className="min-w-0">
                  <h4 className="font-medium text-foreground">{t('services.isPromo')}</h4>
                  <p className="text-sm text-text-secondary">{t('services.promoDesc')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPromo(!isPromo)}
                  className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${isPromo ? 'bg-primary' : 'bg-white/10'}`}
                >
                  <span 
                    className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${isPromo ? 'translate-x-6' : 'translate-x-0'}`} 
                  />
                </button>
              </div>
            </div>
          </form>
        </ScrollIndicatorArea>

        <div className="p-4 sm:p-6 border-t border-white/10 bg-[#0D121A] flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 shrink-0 z-10">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-full sm:w-auto sm:min-w-[110px] h-11 px-5 rounded-xl text-sm font-medium text-text-secondary hover:text-foreground hover:bg-white/5 border border-white/10 sm:border-transparent transition-all disabled:opacity-50 flex items-center justify-center text-center shrink-0 cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="service-form"
            disabled={isSubmitting}
            className="w-full sm:w-auto sm:min-w-[170px] h-11 px-6 rounded-xl text-sm font-medium bg-primary text-background hover:bg-primary/90 transition-all flex items-center justify-center gap-2 text-center disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(32,201,151,0.2)] shrink-0 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                {t('common.saving')}
              </>
            ) : (
              t('services.saveService')
            )}
          </button>
        </div>
      </motion.div>
    </div>

    <LimitReachedModal 
      isOpen={isLimitReached} 
      onClose={() => setIsLimitReached(false)} 
      resourceName="services" 
    />
</>
);
}
