"use client";

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { BusinessSettings } from '@/lib/business';
import {
  ThermalPaperWidth,
  buildBusinessAddressLine,
} from './ticket-helpers';

interface ThermalTicketShellProps {
  id?: string;
  paperWidth: ThermalPaperWidth;
  settings?: BusinessSettings | null;
  fallbackBusinessName: string;
  documentTitle: 'NOTA DE SERVICIO' | 'NOTA DE REMISIÓN';
  folio: string;
  dateText: string;
  timeText: string;
  qrValue: string;
  qrCaption: string;
  policiesText?: string;
  footerMessage: string;
  children: React.ReactNode;
}

// Los logos de Storage no traen CORS; se sirven por un proxy same-origin para que
// carguen en pantalla y también al exportar el ticket a PDF con html2canvas.
function ticketLogoSrc(url: string): string {
  if (/^(data:|blob:|\/)/.test(url)) return url;
  return `/api/public/logo?url=${encodeURIComponent(url)}`;
}

// Convierte el logo a negro/gris mate sobre blanco, empujando todo trazo visible hacia negro: se lee mejor en papel térmico. Se hace en canvas (no con
// filtros CSS) para que pantalla, impresión y PDF de html2canvas queden idénticos.
async function buildThermalLogo(url: string): Promise<string> {
  const img = new Image();
  img.src = ticketLogoSrc(url);
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new Error('empty logo');
  const scale = Math.min(1, 400 / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(img, 0, 0, cw, ch);
  const data = ctx.getImageData(0, 0, cw, ch);
  const px = data.data;
  const total = cw * ch;

  // ¿El logo trae transparencia real? Entonces la "tinta" es todo lo que tenga alfa,
  // sea del color que sea (incluidos textos claros pensados para fondo oscuro).
  let transparent = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) transparent++;
  const hasAlpha = transparent / total > 0.03;

  // Sin transparencia (JPEG con fondo): el fondo es lo más claro y la tinta lo demás.
  const lum = new Float32Array(total);
  let maxLum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    lum[j] = l;
    if (l > maxLum) maxLum = l;
  }
  const bg = Math.max(1, maxLum);

  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const alpha = px[i + 3] / 255;
    const ink = hasAlpha
      ? alpha * (0.8 + 0.2 * (1 - lum[j] / 255))
      : 1 - lum[j] / bg;
    // Casi binario: bajo 0.12 de tinta es blanco, sobre 0.40 es negro mate sólido, y
    // solo el tramo intermedio queda en gris (bordes suaves). Lo que no sea fondo se rellena.
    const k = Math.min(1, Math.max(0, (ink - 0.12) / (0.4 - 0.12)));
    const smooth = k * k * (3 - 2 * k);
    const v = Math.round(255 - smooth * (255 - 17));
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL('image/png');
}

function ZigzagEdge({ position }: { position: 'top' | 'bottom' }) {
  const points =
    position === 'top'
      ? '0,8 8,0 16,8 24,0 32,8 40,0 48,8 56,0 64,8 72,0 80,8 88,0 96,8 104,0 112,8 120,0 128,8 136,0 144,8 152,0 160,8 168,0 176,8 184,0 192,8 200,0 208,8 216,0 224,8 232,0 240,8 248,0 256,8 264,0 272,8 280,0 288,8 296,0 304,8 312,0 320,8 320,8 0,8'
      : '0,0 8,8 16,0 24,8 32,0 40,8 48,0 56,8 64,0 72,8 80,0 88,8 96,0 104,8 112,0 120,8 128,0 136,8 144,0 152,8 160,0 168,8 176,0 184,8 192,0 200,8 208,0 216,8 224,0 232,8 240,0 248,8 256,0 264,8 272,0 280,8 288,0 296,8 304,0 312,8 320,0 320,0 0,0';

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 8"
      preserveAspectRatio="none"
      className="block w-full h-2 print:hidden select-none"
      style={{ display: 'block' }}
    >
      <polygon points={points} fill="#ffffff" />
    </svg>
  );
}

export function ThermalTicketShell({
  id = 'thermal-ticket-content',
  paperWidth,
  settings,
  fallbackBusinessName,
  documentTitle,
  folio,
  dateText,
  timeText,
  qrValue,
  qrCaption,
  policiesText,
  footerMessage,
  children,
}: ThermalTicketShellProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!qrValue) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrValue, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.warn('Could not generate ticket QR:', err);
      });
    return () => {
      active = false;
    };
  }, [qrValue]);

  const [thermalLogo, setThermalLogo] = useState<string>('');
  const logoUrl = settings?.logoUrl || '';

  useEffect(() => {
    let active = true;
    setThermalLogo('');
    if (!logoUrl) return;
    buildThermalLogo(logoUrl)
      .then((url) => {
        if (active) setThermalLogo(url);
      })
      .catch((err) => {
        console.warn('Could not process ticket logo:', err);
        if (active) setThermalLogo(ticketLogoSrc(logoUrl));
      });
    return () => {
      active = false;
    };
  }, [logoUrl]);

  const businessName = (settings?.name || fallbackBusinessName || 'MAAT').trim();
  const tagline = (settings?.receiptTagline || '').trim();
  const phone = (settings?.phone || settings?.whatsapp || '').trim();
  const addressLine = buildBusinessAddressLine(settings);
  const isCompact = paperWidth === '58mm';

  return (
    <div
      className="printable-thermal-ticket mx-auto drop-shadow-[0_14px_32px_rgba(0,0,0,0.45)] print:drop-shadow-none"
      style={{
        width: isCompact ? '252px' : '332px',
        maxWidth: '100%',
      }}
    >
      <ZigzagEdge position="top" />

      <div
        id={id}
        className="w-full"
        style={{
          backgroundColor: '#ffffff',
          color: '#111111',
          fontFamily: "'Inter', 'Helvetica Neue', Arial, sans-serif",
          padding: isCompact ? '12px 12px 14px' : '16px 18px 18px',
          fontSize: isCompact ? '11px' : '12px',
          lineHeight: 1.38,
        }}
      >
        {/* Business Header */}
        <div
          style={{
            textAlign: 'center',
            paddingBottom: '10px',
            borderBottom: '1.5px solid #111111',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              marginBottom: '4px',
            }}
          >
            {logoUrl && thermalLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thermalLogo}
                alt={`Logo ${businessName}`}
                width={44}
                height={44}
                style={{
                  maxHeight: isCompact ? '38px' : '46px',
                  maxWidth: isCompact ? '110px' : '140px',
                  width: 'auto',
                  height: 'auto',
                  objectFit: 'contain',
                }}
              />
            ) : (
              <div
                style={{
                  width: isCompact ? '30px' : '34px',
                  height: isCompact ? '30px' : '34px',
                  borderRadius: '7px',
                  backgroundColor: '#15803d',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: isCompact ? '15px' : '17px',
                  letterSpacing: '-0.02em',
                  flexShrink: 0,
                }}
              >
                {businessName.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div style={{ textAlign: 'left' }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: isCompact ? '12px' : '14px',
                  letterSpacing: '0.02em',
                  lineHeight: 1.05,
                  color: '#111111',
                  textTransform: 'uppercase',
                }}
              >
                {businessName}
              </div>
            </div>
          </div>

          {tagline && (
            <div
              style={{
                fontStyle: 'italic',
                fontSize: isCompact ? '10px' : '11px',
                color: '#222222',
                marginTop: '3px',
              }}
            >
              {tagline}
            </div>
          )}

          {(phone || addressLine) && (
            <div
              style={{
                fontSize: isCompact ? '9.5px' : '10px',
                color: '#374151',
                marginTop: '4px',
                lineHeight: 1.3,
              }}
            >
              {phone && <div>Tel: {phone}</div>}
              {addressLine && <div>{addressLine}</div>}
            </div>
          )}
        </div>

        {/* Document Title & Folio / Date */}
        <div
          style={{
            paddingTop: '10px',
            paddingBottom: '9px',
            borderBottom: '1px dashed #6b7280',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              fontWeight: 800,
              fontSize: isCompact ? '13.5px' : '15.5px',
              letterSpacing: '0.03em',
              color: '#111111',
              marginBottom: '6px',
            }}
          >
            {documentTitle}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: '6px',
              marginBottom: '3px',
              fontSize: isCompact ? '11.5px' : '12.5px',
            }}
          >
            <span style={{ fontWeight: 700 }}>Folio:</span>
            <span
              style={{
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '0.01em',
              }}
            >
              {folio}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '8px',
              fontSize: isCompact ? '10.5px' : '11.5px',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>
              <strong>Fecha:</strong> {dateText}
            </span>
            <span>
              <strong>Hora:</strong> {timeText}
            </span>
          </div>
        </div>

        {/* Specific Ticket Body */}
        <div>{children}</div>

        {/* QR Verification Block */}
        <div
          style={{
            paddingTop: '10px',
            paddingBottom: '10px',
            borderTop: '1px dashed #6b7280',
            display: 'flex',
            alignItems: 'center',
            gap: isCompact ? '8px' : '10px',
          }}
        >
          <div style={{ flexShrink: 0 }}>
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="Código QR de verificación"
                width={isCompact ? 74 : 92}
                height={isCompact ? 74 : 92}
                style={{
                  width: isCompact ? '74px' : '92px',
                  height: isCompact ? '74px' : '92px',
                  display: 'block',
                }}
              />
            ) : (
              <div
                style={{
                  width: isCompact ? '74px' : '92px',
                  height: isCompact ? '74px' : '92px',
                  border: '1px solid #d1d5db',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '9px',
                  color: '#6b7280',
                }}
              >
                QR
              </div>
            )}
          </div>

          <div
            style={{
              width: '1px',
              alignSelf: 'stretch',
              backgroundColor: '#9ca3af',
              margin: '4px 0',
              flexShrink: 0,
            }}
          />

          <div
            style={{
              flex: 1,
              fontSize: isCompact ? '9.5px' : '10.5px',
              lineHeight: 1.32,
              color: '#1f2937',
            }}
          >
            <svg
              aria-hidden="true"
              width={isCompact ? 18 : 22}
              height={isCompact ? 18 : 22}
              viewBox="0 0 24 24"
              fill="none"
              style={{ marginBottom: '4px', display: 'block' }}
            >
              <path
                d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2Z"
                stroke="#15803d"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M8.5 12.2L10.8 14.5L15.8 9.5"
                stroke="#15803d"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div>{qrCaption}</div>
          </div>
        </div>

        {/* Policies */}
        {policiesText && (
          <div
            style={{
              borderTop: '1px dashed #9ca3af',
              paddingTop: '7px',
              paddingBottom: '7px',
              fontSize: isCompact ? '8.5px' : '9px',
              lineHeight: 1.32,
              color: '#374151',
              textAlign: 'justify',
              whiteSpace: 'pre-wrap',
            }}
          >
            <strong style={{ color: '#111111' }}>Políticas: </strong>
            {policiesText}
          </div>
        )}

        {/* Footer Message */}
        <div
          style={{
            borderTop: '1px dashed #9ca3af',
            paddingTop: '9px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              fontStyle: 'italic',
              fontSize: isCompact ? '12px' : '13px',
              color: '#111111',
              whiteSpace: 'pre-wrap',
            }}
          >
            {footerMessage}
          </div>
          <svg
            aria-hidden="true"
            viewBox="0 0 120 8"
            width="110"
            height="7"
            style={{ margin: '3px auto 0', display: 'block' }}
          >
            <path
              d="M4 6 Q60 0 116 5"
              stroke="#15803d"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </div>
      </div>

      <ZigzagEdge position="bottom" />

      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page {
                size: ${paperWidth} auto;
                margin: 0;
              }
              html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
              }
              body * {
                visibility: hidden;
              }
              .printable-thermal-ticket,
              .printable-thermal-ticket * {
                visibility: visible;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              .printable-thermal-ticket {
                position: fixed !important;
                left: 0 !important;
                top: 0 !important;
                width: ${paperWidth} !important;
                max-width: ${paperWidth} !important;
                margin: 0 !important;
                padding: 0 !important;
                box-shadow: none !important;
                filter: none !important;
              }
            }
          `,
        }}
      />
    </div>
  );
}
