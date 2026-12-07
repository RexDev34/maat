"use client";

import React, { useRef, useState, useEffect } from 'react';
import { validateCustomerSignature } from '@maat/core';
import { useTranslation } from '@/context/LanguageContext';

interface DigitalSignaturePadProps {
  customerName: string;
  onConfirmSignature: (signatureDataUrl: string, signerName: string) => Promise<void>;
  onOpenPolicies?: () => void;
  isLoading?: boolean;
}

export function DigitalSignaturePad({
  customerName,
  onConfirmSignature,
  onOpenPolicies,
  isLoading = false,
}: DigitalSignaturePadProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState(customerName || '');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Resize canvas according to display DPI for crisp strokes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;

    ctx.scale(dpr, dpr);
    ctx.strokeStyle = '#00f5b4'; // Primary cyan accent
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    if ('touches' in e && e.touches.length > 0) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top,
      };
    } else if ('clientX' in e) {
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    }
    return { x: 0, y: 0 };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (isLoading) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
    setValidationError(null);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing || isLoading) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Prevent scrolling while signing on mobile
    if ('touches' in e) {
      e.preventDefault();
    }

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.closePath();
    setIsDrawing(false);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    setHasStroke(false);
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!termsAccepted) {
      setValidationError(t('digitalSignature.errTermsRequired'));
      return;
    }

    if (!signerName.trim()) {
      setValidationError(t('digitalSignature.errNameRequired'));
      return;
    }

    if (!hasStroke || !canvasRef.current) {
      setValidationError(t('digitalSignature.errStrokeRequired'));
      return;
    }

    const dataUrl = canvasRef.current.toDataURL('image/png');
    const validation = validateCustomerSignature(dataUrl);
    if (!validation.valid) {
      setValidationError(validation.reason || t('digitalSignature.errInvalidSignature'));
      return;
    }

    try {
      await onConfirmSignature(dataUrl, signerName.trim());
    } catch (err: any) {
      setValidationError(err.message || t('digitalSignature.errSaveFailed'));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <label className="block text-xs font-semibold text-foreground">
          {t('digitalSignature.signerNameLabel')}
        </label>
        <input
          type="text"
          value={signerName}
          onChange={(e) => setSignerName(e.target.value)}
          placeholder={t('digitalSignature.signerNamePlaceholder')}
          required
          disabled={isLoading}
          className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-foreground text-sm focus:outline-none focus:border-primary transition"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-foreground">
            {t('digitalSignature.drawSignatureLabel')}
          </label>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasStroke || isLoading}
            className="text-xs text-text-secondary hover:text-rose-400 transition disabled:opacity-30 disabled:hover:text-text-secondary"
          >
            {t('digitalSignature.clearSignature')}
          </button>
        </div>

        <div className="relative rounded-2xl border-2 border-dashed border-white/20 bg-black/40 overflow-hidden touch-none">
          <canvas
            ref={canvasRef}
            className="w-full h-44 cursor-crosshair block"
            onMouseDown={startDrawing}
            onMouseMove={draw}
            onMouseUp={stopDrawing}
            onMouseLeave={stopDrawing}
            onTouchStart={startDrawing}
            onTouchMove={draw}
            onTouchEnd={stopDrawing}
          />
          {!hasStroke && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-text-secondary text-xs opacity-50 select-none">
              {t('digitalSignature.drawPrompt')}
            </div>
          )}
          <div className="absolute bottom-2 left-4 right-4 border-b border-white/10 pointer-events-none" />
        </div>
      </div>

      {/* Terms Checkbox */}
      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
        <label className="flex items-start gap-2.5 cursor-pointer text-xs text-foreground/90 select-none">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            disabled={isLoading}
            className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-0 bg-background border-border"
          />
          <span className="leading-relaxed">
            {t('digitalSignature.termsAgreementPrefix')} <strong>{t('digitalSignature.termsOfService')}</strong>, {t('digitalSignature.warrantyClause')} {t('digitalSignature.abandonmentNotice') ? '' : ''}
            <strong className="text-amber-300"> {t('digitalSignature.abandonmentClause')} </strong> {t('digitalSignature.abandonmentNotice')}
          </span>
        </label>

        {onOpenPolicies && (
          <div className="pl-6">
            <button
              type="button"
              onClick={onOpenPolicies}
              className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
            >
              {t('digitalSignature.viewPoliciesLink')}
            </button>
          </div>
        )}
      </div>

      {validationError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium">
          {validationError}
        </div>
      )}

      <button
        type="submit"
        disabled={isLoading || !hasStroke || !termsAccepted}
        className="w-full py-3 px-4 rounded-xl font-bold text-sm text-black bg-primary hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100 transition shadow-lg shadow-primary/20 flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <svg className="animate-spin h-4 w-4 text-black" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            {t('digitalSignature.savingBtn')}
          </>
        ) : (
          <>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            {t('digitalSignature.confirmBtn')}
          </>
        )}
      </button>
    </form>
  );
}
