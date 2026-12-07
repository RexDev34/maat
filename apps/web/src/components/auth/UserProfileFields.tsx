"use client";

import React, { useRef, useState } from 'react';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { useTranslation } from '@/context/LanguageContext';

export interface UserProfileFormValues {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  jobTitle: string;
  photoPreviewUrl: string;
  photoFile: File | null;
  photoRemoved: boolean;
}

interface UserProfileFieldsProps {
  values: UserProfileFormValues;
  onChange: (patch: Partial<UserProfileFormValues>) => void;
  disabled?: boolean;
  emailReadOnly?: boolean;
}

export function UserProfileFields({
  values,
  onChange,
  disabled = false,
  emailReadOnly = false,
}: UserProfileFieldsProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState<string>('');

  const initial = (values.fullName || values.email || 'U').trim().charAt(0).toUpperCase();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError(t('onboarding.photoInvalidType'));
      e.target.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setPhotoError(t('onboarding.photoTooLarge'));
      e.target.value = '';
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    onChange({
      photoFile: file,
      photoPreviewUrl: previewUrl,
      photoRemoved: false,
    });
  };

  const handleRemovePhoto = () => {
    setPhotoError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onChange({
      photoFile: null,
      photoPreviewUrl: '',
      photoRemoved: true,
    });
  };

  const hasPhoto = Boolean(values.photoPreviewUrl && !values.photoRemoved);

  return (
    <div className="space-y-4">
      {/* Profile Photo Picker */}
      <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row items-center gap-4">
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('onboarding.changePhotoBtn')}
          className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-primary/40 hover:border-primary bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center shrink-0 group transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {hasPhoto ? (
            <img
              src={values.photoPreviewUrl}
              alt={values.fullName || t('onboarding.profilePhotoLabel')}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-2xl font-heading font-bold text-primary select-none">
              {initial}
            </span>
          )}
          <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[11px] font-semibold text-white">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </span>
        </button>

        <div className="flex-1 text-center sm:text-left min-w-0 space-y-1.5">
          <div>
            <p className="text-xs sm:text-sm font-semibold text-foreground">
              {t('onboarding.profilePhotoLabel')}
            </p>
            <p className="text-[11px] text-text-secondary/80 leading-relaxed">
              {t('onboarding.profilePhotoHint')}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileChange}
              disabled={disabled}
              className="hidden"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/35 text-primary text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {hasPhoto ? t('onboarding.changePhotoBtn') : t('onboarding.uploadPhotoBtn')}
            </button>
            {hasPhoto && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemovePhoto}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-text-secondary hover:text-red-300 text-xs font-medium transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t('onboarding.removePhotoBtn')}
              </button>
            )}
          </div>

          {photoError && (
            <p role="alert" className="text-[11px] text-red-400">
              {photoError}
            </p>
          )}
        </div>
      </div>

      {/* Full Name & Email */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="profile-full-name"
            className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5"
          >
            {t('onboarding.fullNameLabel')}
          </label>
          <input
            id="profile-full-name"
            type="text"
            required
            disabled={disabled}
            value={values.fullName}
            onChange={(e) => onChange({ fullName: e.target.value })}
            placeholder={t('onboarding.fullNamePlaceholder')}
            className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-3.5 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="profile-email"
            className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5"
          >
            {t('onboarding.emailLabel')}
          </label>
          <input
            id="profile-email"
            type="email"
            required
            readOnly={emailReadOnly}
            disabled={disabled}
            value={values.email}
            onChange={(e) => onChange({ email: e.target.value })}
            placeholder={t('auth.emailPlaceholder')}
            className={`w-full h-11 bg-input/50 border border-white/10 rounded-xl px-3.5 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50 ${
              emailReadOnly ? 'opacity-80 cursor-not-allowed' : ''
            }`}
          />
        </div>
      </div>

      {/* Phone */}
      <div>
        <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
          {t('onboarding.phoneLabel')}
        </label>
        <PhoneInput
          value={values.phone}
          onChange={(val) => onChange({ phone: val })}
          placeholder="55 1234 5678"
        />
        <p className="text-[11px] text-text-secondary/70 mt-1.5">
          {t('onboarding.phoneHint')}
        </p>
      </div>

      {/* Optional Address & Job Title */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="profile-address"
            className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5"
          >
            {t('onboarding.addressLabel')}
          </label>
          <input
            id="profile-address"
            type="text"
            disabled={disabled}
            value={values.address}
            onChange={(e) => onChange({ address: e.target.value })}
            placeholder={t('onboarding.addressPlaceholder')}
            className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-3.5 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="profile-job-title"
            className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5"
          >
            {t('onboarding.jobTitleLabel')}
          </label>
          <input
            id="profile-job-title"
            type="text"
            disabled={disabled}
            value={values.jobTitle}
            onChange={(e) => onChange({ jobTitle: e.target.value })}
            placeholder={t('onboarding.jobTitlePlaceholder')}
            className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-3.5 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
}
