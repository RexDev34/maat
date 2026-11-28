import { jsPDF } from 'jspdf';
import { ServiceOrder } from '@maat/types';
import { BusinessSettings } from './business';

export function computeOrderContentHash(order: ServiceOrder): string {
  const payload = JSON.stringify({
    folio: order.folio,
    status: order.status,
    customerName: order.customerName,
    device: order.device,
    totalQuoted: order.totalQuoted,
    amountPaid: order.amountPaid,
    balanceDue: order.balanceDue,
    warrantyDays: order.warrantyDays,
    deliveredAt: order.deliveredAt,
    parts: (order.parts || []).map((p) => ({ id: p.productId, q: p.quantity })),
  });

  // Simple, deterministic string hash
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    const char = payload.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `h_${Math.abs(hash)}`;
}

export function generateRemissionPdf(
  order: ServiceOrder,
  businessSettings?: BusinessSettings | null
): ArrayBuffer {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const businessName = businessSettings?.name || 'Taller de Servicio y Reparación';

  // --- 1. ENCABEZADO ---
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(margin, y, contentWidth, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(businessName.toUpperCase(), margin + 5, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184); // Slate 400
  doc.text('NOTA DE REMISIÓN / SERVICIO Y MANTENIMIENTO TÉCNICO', margin + 5, y + 15);

  // Folio a la derecha
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(0, 255, 194); // Neon primary
  doc.text(order.folio, pageWidth - margin - 5, y + 9, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  const now = new Date();
  doc.text(`Fecha: ${now.toLocaleDateString('es-MX')}`, pageWidth - margin - 5, y + 16, {
    align: 'right',
  });

  y += 28;

  // --- 2. DATOS DEL CLIENTE Y ESTADO ---
  doc.setFillColor(248, 250, 252); // Gray 50
  doc.setDrawColor(226, 232, 240); // Gray 200
  doc.rect(margin, y, contentWidth, 18, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('CLIENTE:', margin + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(order.customerName, margin + 22, y + 6);

  if (order.customerPhone) {
    doc.setFont('helvetica', 'bold');
    doc.text('TELÉFONO:', margin + 4, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.text(order.customerPhone, margin + 24, y + 12);
  }

  // Estado a la derecha
  doc.setFont('helvetica', 'bold');
  doc.text('ESTADO ACTUAL:', pageWidth / 2 + 5, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(order.status, pageWidth / 2 + 36, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.text('TÉCNICO:', pageWidth / 2 + 5, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(order.assignedTechName || 'Por asignar', pageWidth / 2 + 23, y + 12);

  y += 23;

  // --- 3. DATOS DEL BIEN / EQUIPO EN SERVICIO ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DATOS DEL BIEN O EQUIPO EN SERVICIO', margin, y);
  y += 3;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Bien / Modelo:', margin, y);
  doc.setFont('helvetica', 'normal');
  const typeText = order.device.type ? `${order.device.type} ` : '';
  doc.text(`${typeText}${order.device.brand} ${order.device.model} (${order.device.color || 'Sin color'})`, margin + 24, y);

  doc.setFont('helvetica', 'bold');
  const idLabel = (order.device.identifierLabel || 'ID / Serie / IMEI') + ':';
  doc.text(idLabel, pageWidth / 2, y);
  doc.setFont('helvetica', 'normal');
  doc.text(order.device.imeiOrSerial || 'N/A', pageWidth / 2 + 28, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text('Accesorios:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(order.device.accessories || 'Ninguno', margin + 20, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text('Condición física:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(order.device.condition || 'Revisado en mostrador', margin + 26, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text('Falla reportada:', margin, y);
  doc.setFont('helvetica', 'normal');
  const splitProblem = doc.splitTextToSize(order.device.problemDescription, contentWidth - 25);
  doc.text(splitProblem, margin + 25, y);
  y += splitProblem.length * 4.5 + 4;

  // --- 4. SERVICIOS Y REFACCIONES UTILIZADAS ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DETALLE DE REPARACIÓN Y REFACCIONES', margin, y);
  y += 3;

  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  if (order.serviceName) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Servicio:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(order.serviceName, margin + 17, y);
    y += 6;
  }

  if (order.parts && order.parts.length > 0) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Refacciones instaladas:', margin, y);
    y += 4;

    doc.setFont('helvetica', 'normal');
    order.parts.forEach((p) => {
      doc.text(`• ${p.productName} (Cantidad: ${p.quantity})`, margin + 4, y);
      y += 4.5;
    });
    y += 2;
  }

  // --- 5. RESUMEN FINANCIERO ---
  y += 2;
  doc.setFillColor(248, 250, 252);
  doc.rect(pageWidth / 2, y, contentWidth / 2, 28, 'FD');

  const startFinX = pageWidth / 2 + 5;
  const valFinX = pageWidth - margin - 5;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Cotización total acordada:', startFinX, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.text(`$${order.totalQuoted.toFixed(2)}`, valFinX, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.text('Total pagado / anticipos:', startFinX, y + 14);
  doc.setFont('helvetica', 'bold');
  doc.text(`$${order.amountPaid.toFixed(2)}`, valFinX, y + 14, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(order.balanceDue > 0 ? 180 : 20, order.balanceDue > 0 ? 83 : 150, order.balanceDue > 0 ? 9 : 60);
  doc.text('SALDO PENDIENTE:', startFinX, y + 22);
  doc.text(`$${order.balanceDue.toFixed(2)}`, valFinX, y + 22, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  y += 35;

  // --- 6. GARANTÍA Y CLÁUSULA DE ABANDONO A 30 DÍAS ---
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 32, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('PÓLIZA DE GARANTÍA:', margin + 4, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const warrantyText =
    order.status === 'ENTREGADO' && order.deliveredAt
      ? `Garantía de ${order.warrantyDays} días vigente a partir de la entrega. Finaliza el ${
          order.warrantyEndsAt?.toLocaleDateString?.('es-MX') ||
          (order.warrantyEndsAt instanceof Date ? order.warrantyEndsAt.toLocaleDateString('es-MX') : '')
        }. Aplica únicamente sobre el trabajo realizado y piezas reemplazadas (se anula por golpes, humedad o manipulación externa).`
      : `Este servicio cuenta con ${order.warrantyDays} días de garantía a partir de la entrega. Aplica únicamente sobre la mano de obra y piezas instaladas contra defectos de fábrica.`;

  const splitWarranty = doc.splitTextToSize(warrantyText, contentWidth - 8);
  doc.text(splitWarranty, margin + 4, y + 10);

  // Cláusula de abandono a 30 días
  doc.setFont('helvetica', 'bold');
  doc.text('CLÁUSULA DE RESGUARDO Y ABANDONO (30 DÍAS):', margin + 4, y + 18);

  doc.setFont('helvetica', 'normal');
  const abandonmentText =
    'El cliente cuenta con 30 días naturales a partir de la notificación de LISTO para liquidar y retirar su equipo. Transcurrido este plazo sin retiro, el bien causa abandono legal y el taller queda facultado para enajenarlo o destinarlo a recuperación de costos de refacciones y almacenaje, conforme a los términos aceptados.';
  const splitAbandonment = doc.splitTextToSize(abandonmentText, contentWidth - 8);
  doc.text(splitAbandonment, margin + 4, y + 23);

  y += 40;

  // --- 7. FIRMAS ---
  doc.setDrawColor(148, 163, 184);

  // Si existe firma digital capturada, incrustarla
  if (order.customerSignature && order.customerSignature.startsWith('data:image/')) {
    try {
      doc.addImage(order.customerSignature, 'PNG', margin + 12, y - 6, 50, 15);
    } catch (err) {
      console.warn('No fue posible incrustar la imagen de firma en el PDF:', err);
    }
  }

  doc.line(margin + 10, y + 10, margin + 65, y + 10);
  doc.line(pageWidth - margin - 65, y + 10, pageWidth - margin - 10, y + 10);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);

  if (order.customerSignature) {
    doc.text(`Firmado digitalmente: ${order.signedByUserName || order.customerName}`, margin + 37.5, y + 14, { align: 'center' });
    if (order.signedAt) {
      const signDate = new Date(order.signedAt?.toDate?.() || order.signedAt).toLocaleDateString('es-MX');
      doc.text(`Fecha de aceptación: ${signDate}`, margin + 37.5, y + 17.5, { align: 'center' });
    }
  } else {
    doc.text('Firma de conformidad y aceptación de términos', margin + 37.5, y + 15, { align: 'center' });
  }

  doc.text('Sello / Firma del taller', pageWidth - margin - 37.5, y + 15, { align: 'center' });

  // Pie de página
  doc.setFontSize(7);
  doc.text('Documento oficial emitido por el sistema MAAT.', pageWidth / 2, 270, { align: 'center' });

  return doc.output('arraybuffer');
}
