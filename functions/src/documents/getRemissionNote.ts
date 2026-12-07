import { onCall } from "firebase-functions/v2/https";
import * as crypto from "crypto";
import { jsPDF } from "jspdf";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db } from "../shared/firestore";
import {
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import { verifyBusinessMember } from "../security/authorization";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function maskSensitiveText(value: string): string {
  const clean = value.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

export interface GetRemissionNoteRequest {
  businessId: string;
  orderId: string;
  token?: string;
  kind?: string;
}

export const documentsGetRemissionNote = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as GetRemissionNoteRequest;
    const businessId = data.businessId ? String(data.businessId).trim() : "";
    const orderId = data.orderId ? String(data.orderId).trim() : "";
    const trackingToken = data.token ? String(data.token).trim() : "";

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(orderId)) {
      invalidArgumentError("Se requieren businessId y orderId válidos.");
    }

    const [bizSnap, orderSnap] = await Promise.all([
      db.collection("businesses").doc(businessId).get(),
      db.collection("businesses").doc(businessId).collection("serviceOrders").doc(orderId).get(),
    ]);

    if (!bizSnap.exists || !orderSnap.exists) {
      notFoundError("Orden de servicio no encontrada.");
    }

    const biz = bizSnap.data() || {};
    const order = orderSnap.data() || {};

    // Strict authorization: business staff, authenticated order owner, or matching publicTrackingToken
    let isFullAuthorized = false;
    let isTokenAuthorized = false;

    const callerUid = request.auth?.uid;
    if (callerUid) {
      if (order.customerId === callerUid || order.linkedUserId === callerUid) {
        isFullAuthorized = true;
      } else {
        try {
          await verifyBusinessMember(request, businessId);
          isFullAuthorized = true;
        } catch {
          // fall through to tracking token check
        }
      }
    }

    if (!isFullAuthorized) {
      const storedToken = typeof order.publicTrackingToken === "string" ? order.publicTrackingToken.trim() : "";
      if (storedToken && trackingToken && timingSafeStringEqual(storedToken, trackingToken)) {
        isTokenAuthorized = true;
      }
    }

    if (!isFullAuthorized && !isTokenAuthorized) {
      permissionDeniedError("No autorizado para descargar esta nota de remisión.");
    }

    // Generar PDF usando jsPDF
    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "letter",
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 16;
    const contentWidth = pageWidth - margin * 2;
    let y = 18;

    const businessName = biz.name || "Taller de Servicio Especializado MAAT";
    const folioStr = order.folio
      ? typeof order.folio === "number"
        ? `OS-${String(order.folio).padStart(6, "0")}`
        : String(order.folio)
      : `OS-${orderId.slice(-6).toUpperCase()}`;

    // 1. ENCABEZADO
    doc.setFillColor(15, 23, 42); // Slate 900
    doc.rect(margin, y, contentWidth, 22, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(businessName.toUpperCase(), margin + 6, y + 9);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(148, 163, 184); // Slate 400
    doc.text("NOTA DE REMISIÓN Y ORDEN DE SERVICIO", margin + 6, y + 16);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(245, 158, 11); // Amber 500
    doc.text(`FOLIO: ${folioStr}`, pageWidth - margin - 6, y + 12, { align: "right" });

    y += 26;

    // 2. DATOS DE CONTROL Y CONTACTO
    doc.setFillColor(248, 250, 252); // Slate 50
    doc.setDrawColor(226, 232, 240); // Slate 200
    doc.rect(margin, y, contentWidth, 24, "FD");

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("DATOS DEL CLIENTE:", margin + 4, y + 6);
    doc.setFont("helvetica", "normal");
    doc.text(`Nombre: ${order.customerName || "Cliente Mostrador"}`, margin + 4, y + 11);
    const displayPhone = order.customerPhone
      ? isFullAuthorized
        ? String(order.customerPhone)
        : maskSensitiveText(String(order.customerPhone))
      : "N/A";
    doc.text(`Teléfono: ${displayPhone}`, margin + 4, y + 16);

    doc.setFont("helvetica", "bold");
    doc.text("DATOS DE LA ORDEN:", margin + 85, y + 6);
    doc.setFont("helvetica", "normal");
    const dateFormatted = order.createdAt?.toDate
      ? order.createdAt.toDate().toLocaleDateString("es-MX")
      : new Date().toLocaleDateString("es-MX");
    doc.text(`Fecha de Ingreso: ${dateFormatted}`, margin + 85, y + 11);
    doc.text(`Estado: ${String(order.status || "RECIBIDO").toUpperCase()}`, margin + 85, y + 16);
    doc.text(`Garantía: ${order.warrantyDays || 30} días`, margin + 85, y + 21);

    y += 28;

    // 3. DESCRIPCIÓN DEL DISPOSITIVO / BIEN
    doc.setFillColor(30, 41, 59); // Slate 800
    doc.rect(margin, y, contentWidth, 7, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("DESCRIPCIÓN DEL BIEN O DISPOSITIVO RECIBIDO", margin + 4, y + 5);

    y += 7;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, 32, "FD");

    const dev = order.device || {};
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text(`Equipo / Marca:`, margin + 4, y + 6);
    doc.setFont("helvetica", "normal");
    doc.text(`${dev.brand || "Generico"} ${dev.model || ""}`.trim(), margin + 35, y + 6);

    doc.setFont("helvetica", "bold");
    doc.text(`Serie / IMEI / Identificador:`, margin + 4, y + 12);
    doc.setFont("helvetica", "normal");
    const rawSerial = dev.imeiOrSerial ? String(dev.imeiOrSerial) : "";
    const displaySerial = rawSerial
      ? isFullAuthorized
        ? rawSerial
        : maskSensitiveText(rawSerial)
      : "No especificado";
    doc.text(displaySerial, margin + 45, y + 12);

    doc.setFont("helvetica", "bold");
    doc.text(`Condición física estética:`, margin + 4, y + 18);
    doc.setFont("helvetica", "normal");
    doc.text(`${dev.condition || "Sin detalles"}`, margin + 42, y + 18);

    doc.setFont("helvetica", "bold");
    doc.text(`Falla reportada:`, margin + 4, y + 24);
    doc.setFont("helvetica", "normal");
    doc.text(`${dev.problemDescription || order.notes || "Revisión técnica"}`, margin + 30, y + 24);

    doc.setFont("helvetica", "bold");
    doc.text(`Accesorios recibidos:`, margin + 4, y + 30);
    doc.setFont("helvetica", "normal");
    doc.text(`${dev.accessories || "Solo equipo"}`, margin + 35, y + 30);

    y += 36;

    // 4. DESGLOSE ECONÓMICO
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, contentWidth, 7, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("DESGLOSE ECONÓMICO (MXN)", margin + 4, y + 5);

    y += 7;
    const totalQuoted = Number(order.totalQuoted || order.total || 0);
    const amountPaid = Number(order.amountPaid || order.paid || 0);
    const balanceDue =
      order.balanceDue != null ? Number(order.balanceDue) : Math.max(0, totalQuoted - amountPaid);

    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentWidth, 18, "FD");

    doc.setTextColor(51, 65, 85);
    doc.setFontSize(9);
    doc.text(`Total Cotizado: $${totalQuoted.toFixed(2)}`, margin + 8, y + 6);
    doc.text(`Anticipo Abonado: $${amountPaid.toFixed(2)}`, margin + 70, y + 6);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(185, 28, 28); // Red 700
    doc.text(`SALDO PENDIENTE: $${balanceDue.toFixed(2)}`, margin + 125, y + 6);

    y += 24;

    // 5. TÉRMINOS Y POLÍTICA DE RESGUARDO Y ABANDONO (30 DÍAS)
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 38, "FD");

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.text("POLÍTICA OFICIAL DE GARANTÍA, RESGUARDO Y ABANDONO:", margin + 4, y + 5);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    const clauseText =
      "1. PÓLIZA DE GARANTÍA: La reparación cuenta con 30 días naturales de garantía a partir de la fecha de entrega sobre el trabajo realizado y componentes sustituidos, no aplicando por humedad o mal uso posterior.\n" +
      "2. PLAZO DE RESGUARDO Y ABANDONO (30 DÍAS): Una vez notificado que el equipo se encuentra en estado 'LISTO PARA RETIRO', el cliente dispone de un plazo máximo de 30 días naturales para liquidar y recoger el bien. Transcurrido dicho plazo sin reclamo o pago, el cliente acepta expresamente que el bien pasa a disposición y enajenación del taller para cubrir los costos de refacciones, mano de obra y almacenamiento incurridos.\n" +
      "3. Aceptación formal de términos mediante firma digital o recepción física.";

    const splitClauses = doc.splitTextToSize(clauseText, contentWidth - 8);
    doc.text(splitClauses, margin + 4, y + 10);

    y += 44;

    // 6. FIRMA DIGITAL / CONFORMIDAD
    doc.setDrawColor(203, 213, 225);
    doc.line(margin + 20, y + 14, margin + 85, y + 14);
    doc.line(margin + 105, y + 14, margin + 170, y + 14);

    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text("Firma de Conformidad del Cliente", margin + 27, y + 18);
    doc.text("Sello / Firma de Recepción del Taller", margin + 110, y + 18);

    if (order.signedByUserName || order.customerSignature) {
      doc.setFont("helvetica", "italic");
      doc.setTextColor(30, 41, 59);
      doc.text(
        `[Firmado digitalmente: ${order.signedByUserName || order.customerName || "Cliente"}]`,
        margin + 25,
        y + 12
      );
    }

    const pdfBuffer = doc.output("arraybuffer");
    const contentBase64 = Buffer.from(pdfBuffer).toString("base64");

    return {
      contentBase64,
      contentType: "application/pdf",
      folio: folioStr,
      businessName,
    };
  }
);
