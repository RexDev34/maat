"use client";

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getBusinessSettings, updateBusinessSettings, uploadBusinessLogo, BusinessSettings } from '@/lib/business';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CustomSelect } from '@/components/ui/CustomSelect';

export default function SettingsPage() {
  const { user } = useAuth();
  const router = useRouter();
  
  const [settings, setSettings] = useState<BusinessSettings>({
    name: '',
    taxRate: 0,
    currency: 'USD',
    receiptFooterMessage: '',
    logoUrl: ''
  });
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) return;
    
    // Check permission
    if (!hasPermission(user.role as Role, 'MANAGE_SETTINGS')) {
      router.push('/admin');
      return;
    }

    const fetchSettings = async () => {
      if (user.currentBusinessId) {
        const data = await getBusinessSettings(user.currentBusinessId);
        if (data) {
          setSettings(data);
          if (data.logoUrl) setLogoPreview(data.logoUrl);
        }
      }
      setLoading(false);
    };
    
    fetchSettings();
  }, [user, router]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  const handleSave = async () => {
    if (!user?.currentBusinessId) return;
    setSaving(true);
    
    try {
      let finalLogoUrl = settings.logoUrl;
      
      if (logoFile) {
        finalLogoUrl = await uploadBusinessLogo(user.currentBusinessId, logoFile);
      }
      
      const updates = {
        ...settings,
        logoUrl: finalLogoUrl
      };
      
      await updateBusinessSettings(user.currentBusinessId, updates);
      
      setSettings(updates);
      setLogoFile(null);
      
      alert("Settings saved successfully!");
    } catch (err) {
      console.error("Error saving settings:", err);
      alert("Failed to save settings.");
    }
    
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-3xl font-heading font-bold text-foreground">Business Settings</h1>
        <p className="text-text-secondary mt-1">Manage your store information and preferences.</p>
      </div>
      
      <div className="bg-card glass-panel border border-white/5 rounded-3xl p-8 space-y-8">
        
        {/* Basic Information */}
        <section>
          <h2 className="text-xl font-medium mb-4">Basic Information</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">Business Name</label>
              <input 
                type="text" 
                value={settings.name}
                onChange={(e) => setSettings({...settings, name: e.target.value})}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="My Store"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">Store Logo</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div 
                  className="w-24 h-24 shrink-0 rounded-2xl bg-input/50 border-2 border-dashed border-white/10 flex flex-col items-center justify-center overflow-hidden cursor-pointer hover:border-primary transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {logoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoPreview} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <svg className="w-8 h-8 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <div>
                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-white/10 text-foreground font-medium py-2 px-4 rounded-xl hover:bg-white/20 transition-all text-sm mb-2"
                  >
                    Upload New Image
                  </button>
                  <p className="text-xs text-text-secondary">Recommended size: 500x500px (PNG, JPG, SVG).</p>
                  <input 
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                    accept="image/*"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Financial Settings */}
        <section>
          <h2 className="text-xl font-medium mb-4">Financial Preferences</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">Default Tax Rate (%)</label>
              <input 
                type="number" 
                value={settings.taxRate}
                onChange={(e) => setSettings({...settings, taxRate: parseFloat(e.target.value) || 0})}
                min="0"
                step="0.1"
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="16.0"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">Currency</label>
              <CustomSelect 
                value={settings.currency}
                onChange={(val) => setSettings({...settings, currency: val})}
                options={[
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'MXN', label: 'MXN ($)' },
                  { value: 'EUR', label: 'EUR (€)' },
                  { value: 'GBP', label: 'GBP (£)' },
                ]}
              />
            </div>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Receipt Settings */}
        <section>
          <h2 className="text-xl font-medium mb-4">Receipt Appearance</h2>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">Footer Message</label>
            <textarea 
              value={settings.receiptFooterMessage}
              onChange={(e) => setSettings({...settings, receiptFooterMessage: e.target.value})}
              rows={3}
              className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
              placeholder="Thank you for your purchase!"
            ></textarea>
            <p className="text-xs text-text-secondary mt-2">This message will appear at the bottom of printed and PDF receipts.</p>
          </div>
        </section>
        
        <div className="flex justify-end pt-4">
          <button 
            onClick={handleSave}
            disabled={saving}
            className="bg-primary text-background font-bold py-3 px-8 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? (
              <>
                <div className="animate-spin w-4 h-4 border-2 border-background border-t-transparent rounded-full"></div>
                Saving...
              </>
            ) : (
              'Save Changes'
            )}
          </button>
        </div>
        
      </div>
    </div>
  );
}
