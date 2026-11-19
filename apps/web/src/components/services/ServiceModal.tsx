"use client";

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { addService, updateService, uploadServiceImage, Service } from '@/lib/services';
import { useAuth } from '@/components/auth/AuthProvider';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';

interface ServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  service?: Service; // If provided, we are editing
}

export default function ServiceModal({ isOpen, onClose, onSuccess, service }: ServiceModalProps) {
  const { user } = useAuth();
  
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
        // Format to YYYY-MM-DD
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
      setError('Name and price are required');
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

      if (service?.id) {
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
        className="relative w-full max-w-2xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="p-6 border-b border-white/5 flex items-center justify-between sticky top-0 bg-card/80 backdrop-blur-md z-10">
          <h2 className="text-xl font-semibold text-foreground">
            {service ? 'Edit Service' : 'Add New Service'}
          </h2>
          <button 
            onClick={onClose}
            disabled={isSubmitting}
            className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all disabled:opacity-50"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto p-6 custom-scrollbar">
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
              <label className="block text-sm font-medium text-text-secondary mb-2">Service Image</label>
              <div 
                onClick={() => fileInputRef.current?.click()}
                className={`
                  w-full h-40 rounded-xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden relative group
                  ${imagePreview ? 'border-primary/50' : 'border-white/10 hover:border-white/20 hover:bg-white/5'}
                `}
              >
                {imagePreview ? (
                  <>
                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <span className="text-white font-medium flex items-center gap-2">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        Change Image
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-center text-text-secondary group-hover:text-foreground transition-colors">
                    <svg className="w-8 h-8 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <span className="text-sm font-medium block">Click to upload</span>
                    <span className="text-xs opacity-70">PNG, JPG up to 5MB</span>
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
                  <label className="block text-sm font-medium text-text-secondary mb-2">Service Title *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="e.g. Desbloqueo de iPhone"
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">Description</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what the service includes..."
                    rows={3}
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Price ($) *</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">$</span>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    required
                    min="0"
                    step="0.01"
                    className="w-full bg-input/50 border border-white/10 rounded-xl pl-8 pr-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Estimated Duration</label>
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="e.g. 30 min, 1 hora"
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Estimated Delivery Time</label>
                <input
                  type="text"
                  value={estimatedDeliveryTime}
                  onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
                  placeholder="e.g. 24 horas, Mismo día"
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">Expiration Date (Optional)</label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none [color-scheme:dark]"
                />
                <p className="text-xs text-text-secondary mt-1">If set, the service will disappear after this date.</p>
              </div>

              <div className="md:col-span-2 flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-xl">
                <div>
                  <h4 className="font-medium text-foreground">¿Es una Promoción?</h4>
                  <p className="text-sm text-text-secondary">Si se activa, el servicio tendrá un listón de "Promo" en el sistema de ventas.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPromo(!isPromo)}
                  className={`w-12 h-6 rounded-full transition-colors relative ${isPromo ? 'bg-primary' : 'bg-white/10'}`}
                >
                  <span 
                    className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${isPromo ? 'translate-x-6' : 'translate-x-0'}`} 
                  />
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="p-6 border-t border-white/5 bg-card/80 backdrop-blur-md flex justify-end gap-3 sticky bottom-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-text-secondary hover:text-foreground hover:bg-white/5 transition-all disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="service-form"
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-xl text-sm font-medium bg-primary text-background hover:bg-primary/90 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(32,201,151,0.2)]"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                Saving...
              </>
            ) : (
              <>
                {service ? 'Save Changes' : 'Add Service'}
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>

    <LimitReachedModal 
      isOpen={isLimitReached} 
      onClose={() => setIsLimitReached(false)} 
      resourceName="servicios" 
    />
</>
);
}
