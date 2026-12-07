import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { ServiceOrder, ServiceOrderStatus } from '@maat/types';
import { BusinessSettings } from './business';

export function computeOrderContentHash(order: ServiceOrder): string {
  const payload = JSON.stringify({
    folio: order.folio,
    status: order.status,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    device: order.device,
    totalQuoted: order.totalQuoted,
    amountPaid: order.amountPaid,
    balanceDue: order.balanceDue,
    warrantyDays: order.warrantyDays,
    estimatedDeliveryAt: order.estimatedDeliveryAt,
    deliveredAt: order.deliveredAt,
    parts: (order.parts || []).map((p) => ({ id: p.productId, q: p.quantity })),
  });

  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    const char = payload.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `h_t2_${Math.abs(hash)}`;
}

function safeDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? new Date() : val;
  if (typeof val?.toDate === 'function') {
    const d = val.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  }
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatDateDMY(val: any): string {
  const d = safeDate(val);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatTime12h(val: any): string {
  const d = safeDate(val);
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatMoney(amount: number, currency = 'MXN', includeCurrency = false): string {
  const n = Number.isFinite(amount) ? amount : 0;
  const str = n.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return includeCurrency ? `$${str} ${currency.toUpperCase()}` : `$${str}`;
}

function formatStatusLabel(status: ServiceOrderStatus): {
  label: string;
  rgb: [number, number, number];
  textRgb: [number, number, number];
} {
  switch (status) {
    case 'RECIBIDO':
      return { label: 'Recibido', rgb: [224, 242, 254], textRgb: [12, 74, 110] };
    case 'EN_PROCESO':
      return { label: 'En proceso', rgb: [190, 242, 100], textRgb: [26, 46, 5] };
    case 'LISTO':
      return { label: 'Listo', rgb: [134, 239, 172], textRgb: [20, 83, 45] };
    case 'ENTREGADO':
      return { label: 'Entregado', rgb: [209, 250, 229], textRgb: [6, 78, 59] };
    case 'CANCELADO':
      return { label: 'Cancelado', rgb: [254, 205, 211], textRgb: [136, 19, 55] };
    case 'ABANDONADO':
      return { label: 'Abandonado', rgb: [253, 230, 138], textRgb: [120, 53, 15] };
    default:
      return { label: String(status), rgb: [229, 231, 235], textRgb: [17, 24, 39] };
  }
}

function formatPaymentMethod(method?: string): string {
  switch ((method || '').toUpperCase()) {
    case 'CASH':
      return 'Efectivo';
    case 'CARD':
      return 'Tarjeta de Crédito / Débito';
    case 'TRANSFER':
      return 'Transferencia Bancaria';
    default:
      return method || 'Por definir';
  }
}

function drawDashedLine(doc: jsPDF, x1: number, y: number, x2: number) {
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.22);
  const dash = 1.4;
  const gap = 1.1;
  let cx = x1;
  while (cx < x2) {
    const end = Math.min(cx + dash, x2);
    doc.line(cx, y, end, y);
    cx += dash + gap;
  }
}

function renderThermalServiceTicket(
  doc: jsPDF,
  order: ServiceOrder,
  businessSettings: BusinessSettings | null | undefined,
  qrDataUrl: string | null,
  pageWidth: number
): number {
  const margin = pageWidth <= 60 ? 3.5 : 5;
  const contentWidth = pageWidth - margin * 2;
  const currency = (businessSettings?.currency || 'MXN').toUpperCase();
  const businessName = (businessSettings?.name || 'MAAT SERVICES').trim();
  const tagline = (businessSettings?.receiptTagline || '').trim();
  const phone = (businessSettings?.phone || businessSettings?.whatsapp || '').trim();
  const addressLine = [businessSettings?.address, businessSettings?.city, businessSettings?.state]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .join(', ');

  let y = 7;

  // --- 1. BUSINESS HEADER ---
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(pageWidth <= 60 ? 12 : 14);
  const nameLines = doc.splitTextToSize(businessName.toUpperCase(), contentWidth);
  doc.text(nameLines, pageWidth / 2, y, { align: 'center' });
  y += nameLines.length * 5;

  if (tagline) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(45, 45, 45);
    const tagLines = doc.splitTextToSize(tagline, contentWidth);
    doc.text(tagLines, pageWidth / 2, y, { align: 'center' });
    y += tagLines.length * 3.5;
  }

  if (phone || addressLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(75, 85, 99);
    if (phone) {
      doc.text(`Tel: ${phone}`, pageWidth / 2, y, { align: 'center' });
      y += 3.2;
    }
    if (addressLine) {
      const addrLines = doc.splitTextToSize(addressLine, contentWidth);
      doc.text(addrLines, pageWidth / 2, y, { align: 'center' });
      y += addrLines.length * 3.1;
    }
  }

  y += 1.5;
  doc.setDrawColor(17, 17, 17);
  doc.setLineWidth(0.45);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // --- 2. DOCUMENT TITLE & FOLIO ---
  doc.setTextColor(17, 17, 17);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(pageWidth <= 60 ? 10.5 : 12);
  doc.text('NOTA DE SERVICIO', pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'bold');
  doc.text(`Folio: ${order.folio || order.id}`, margin, y);
  y += 4;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha: ${formatDateDMY(order.createdAt)}`, margin, y);
  doc.text(`Hora: ${formatTime12h(order.createdAt)}`, pageWidth - margin, y, { align: 'right' });
  y += 3.5;

  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 4.5;

  // --- 3. DATOS DEL SERVICIO ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(17, 17, 17);
  doc.text('Datos del Servicio', margin, y);
  y += 4.2;

  const labelW = pageWidth <= 60 ? 16 : 19;
  const valW = contentWidth - labelW;

  const drawRow = (label: string, value: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(17, 17, 17);
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(value, valW);
    doc.text(lines, margin + labelW, y);
    y += Math.max(1, lines.length) * 3.6 + 0.6;
  };

  const equipment = [order.device?.brand, order.device?.model].filter(Boolean).join(' ') || order.device?.type || 'Equipo';
  drawRow('Equipo:', `${equipment}${order.device?.color ? ` (${order.device.color})` : ''}`);

  if (order.device?.imeiOrSerial) {
    drawRow('Serie:', order.device.imeiOrSerial);
  }

  const issueText = order.serviceName
    ? `${order.serviceName}${order.device?.problemDescription ? `: ${order.device.problemDescription}` : ''}`
    : order.device?.problemDescription || 'Revisión general';
  drawRow('Falla:', issueText);

  // Status pill
  const statusInfo = formatStatusLabel(order.status);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(17, 17, 17);
  doc.text('Estatus:', margin, y);
  const pillWidth = doc.getTextWidth(statusInfo.label) + 5;
  doc.setFillColor(...statusInfo.rgb);
  doc.roundedRect(margin + labelW, y - 3.1, pillWidth, 4.3, 2, 2, 'F');
  doc.setTextColor(...statusInfo.textRgb);
  doc.setFontSize(7.5);
  doc.text(statusInfo.label, margin + labelW + 2.5, y - 0.1);
  doc.setTextColor(17, 17, 17);
  y += 4.5;

  if (order.estimatedDeliveryAt) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Entrega estimada:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(formatDateDMY(order.estimatedDeliveryAt), margin + 27, y);
    y += 4;
  }

  if (order.device?.accessories) {
    drawRow('Accesorios:', order.device.accessories);
  }

  y += 0.5;
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 4.5;

  // --- 4. DATOS DEL CLIENTE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text('Datos del Cliente', margin, y);
  y += 4.2;

  drawRow('Nombre:', order.customerName || 'Cliente');
  if (order.customerPhone) {
    drawRow('Teléfono:', order.customerPhone);
  }

  y += 0.5;
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 4.5;

  // --- 5. FORMA DE PAGO Y MONTO ---
  const latestPayment =
    order.payments && order.payments.length > 0
      ? order.payments[order.payments.length - 1]
      : null;
  const paymentMethodText = latestPayment
    ? formatPaymentMethod(latestPayment.paymentMethod)
    : order.balanceDue > 0
      ? 'Pendiente de pago'
      : 'Efectivo';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Forma de Pago:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(paymentMethodText, pageWidth - margin, y, { align: 'right' });
  y += 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Monto:', margin, y);
  doc.text(formatMoney(order.totalQuoted, currency, true), pageWidth - margin, y, {
    align: 'right',
  });
  y += 4;

  if (order.amountPaid > 0 && order.balanceDue > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text('Anticipo / Pagado:', margin, y);
    doc.text(formatMoney(order.amountPaid, currency), pageWidth - margin, y, { align: 'right' });
    y += 3.5;

    doc.setFont('helvetica', 'bold');
    doc.text('Saldo pendiente:', margin, y);
    doc.text(formatMoney(order.balanceDue, currency, true), pageWidth - margin, y, {
      align: 'right',
    });
    y += 4;
  }

  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 3.5;

  // --- 6. QR CODE + VERIFICATION TEXT ---
  const qrSize = pageWidth <= 60 ? 20 : 24;
  if (qrDataUrl) {
    try {
      doc.addImage(qrDataUrl, 'PNG', margin, y, qrSize, qrSize);
    } catch (err) {
      console.warn('Could not embed QR in thermal PDF:', err);
    }
  }

  const dividerX = margin + qrSize + 2.5;
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.25);
  doc.line(dividerX, y + 1, dividerX, y + qrSize - 1);

  const qrTextX = dividerX + 2.5;
  const qrTextW = pageWidth - margin - qrTextX;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pageWidth <= 60 ? 6.8 : 7.5);
  doc.setTextColor(31, 41, 55);
  const qrLines = doc.splitTextToSize(
    'Escanea para consultar el estatus de tu servicio o verificar tu garantía.',
    qrTextW
  );
  doc.text(qrLines, qrTextX, y + 7);
  y += qrSize + 3.5;

  // --- 7. POLICIES ---
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 3.8;

  const warrantyDays = order.warrantyDays || 30;
  const policiesText =
    (businessSettings?.receiptPolicies || '').trim() ||
    `Garantía de ${warrantyDays} días en mano de obra y piezas instaladas contra defectos de fábrica. Equipos no retirados en 30 días tras aviso de LISTO causan abandono.`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(65, 75, 88);
  const policyLines = doc.splitTextToSize(`Políticas: ${policiesText}`, contentWidth);
  doc.text(policyLines, margin, y);
  y += policyLines.length * 2.8 + 2.5;

  // Optional digital signature
  if (order.customerSignature && order.customerSignature.startsWith('data:image/')) {
    try {
      doc.addImage(order.customerSignature, 'PNG', pageWidth / 2 - 16, y, 32, 10);
      y += 11;
      doc.setFontSize(6.5);
      doc.text(
        `Firmado digitalmente: ${order.signedByUserName || order.customerName}`,
        pageWidth / 2,
        y,
        { align: 'center' }
      );
      y += 3.5;
    } catch {
      // ignore invalid signature image
    }
  }

  // --- 8. FOOTER MESSAGE ---
  drawDashedLine(doc, margin, y, pageWidth - margin);
  y += 4.5;

  const footerMsg =
    (businessSettings?.receiptFooterMessage || '').trim() || '¡Gracias por tu confianza!';
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 17, 17);
  const footerLines = doc.splitTextToSize(footerMsg, contentWidth);
  doc.text(footerLines, pageWidth / 2, y, { align: 'center' });
  y += footerLines.length * 4 + 4;

  return y;
}

export async function generateRemissionPdf(
  order: ServiceOrder,
  businessSettings?: BusinessSettings | null,
  trackingUrl?: string
): Promise<ArrayBuffer> {
  const pageWidth = businessSettings?.receiptPaperWidth === '58mm' ? 58 : 80;
  const qrPayload =
    trackingUrl ||
    (order.publicTrackingToken
      ? `https://maat.app/track/${order.publicTrackingToken}`
      : `MAAT|SERVICIO|${order.folio || order.id}`);

  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch (err) {
    console.warn('QR generation failed for PDF:', err);
  }

  // Pass 1: measure exact required ticket height
  const measureDoc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageWidth, 400],
  });
  const requiredHeight = Math.max(
    110,
    Math.ceil(renderThermalServiceTicket(measureDoc, order, businessSettings, qrDataUrl, pageWidth))
  );

  // Pass 2: render onto exact thermal paper height
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageWidth, requiredHeight],
  });
  renderThermalServiceTicket(doc, order, businessSettings, qrDataUrl, pageWidth);

  return doc.output('arraybuffer');
}
