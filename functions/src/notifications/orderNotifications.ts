import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { db, FieldValue, messaging } from "../shared/firestore";
import { getServerCached } from "../shared/cache";

/**
 * Automatically triggers history recording, staff alerts, customer in-app notifications,
 * FCM push notifications, and optional WhatsApp Cloud API / Resend transactional email
 * when a Service Order status changes (RECIBIDO -> EN_PROCESO -> LISTO -> ENTREGADO).
 */
export const onServiceOrderStatusChanged = onDocumentUpdated(
  {
    document: "businesses/{businessId}/serviceOrders/{orderId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeData = event.data?.before?.data();
    const afterData = event.data?.after?.data();

    if (!beforeData || !afterData) return;

    const oldStatus = beforeData.status;
    const newStatus = afterData.status;

    if (oldStatus === newStatus) return;

    const { businessId, orderId } = event.params;
    const folio = afterData.folio || orderId.slice(0, 8);
    const customerName = afterData.customerName || "Cliente";
    const customerPhone = afterData.customerPhone || "";
    const customerEmail = afterData.customerEmail || "";
    const customerUid = afterData.linkedUserId || afterData.customerId || null;
    const trackingToken = afterData.publicTrackingToken || orderId;
    const updatedBy = afterData.updatedBy || "STAFF";

    let businessName = "Taller MAAT";
    let businessSlug = "";
    try {
      const bizData = await getServerCached<Record<string, any>>(
        `biz_meta:${businessId}`,
        async () => {
          const snap = await db.collection("businesses").doc(businessId).get();
          return snap.exists ? snap.data() || {} : {};
        },
        5 * 60_000
      );
      businessName = String(bizData.name || businessName);
      businessSlug = String(bizData.slug || "");
    } catch {
      // ignore
    }

    const trackingUrl = `https://maat.app/track/${trackingToken}`;

    const historyRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId)
      .collection("statusHistory")
      .doc();

    const batch = db.batch();

    // 1. Record transition in statusHistory subcollection
    batch.set(historyRef, {
      fromStatus: oldStatus,
      toStatus: newStatus,
      changedAt: FieldValue.serverTimestamp(),
      changedBy: updatedBy,
      notes: afterData.statusNotes || `Estado actualizado a ${newStatus}`,
    });

    // 2. Staff notification in businesses/{bid}/notifications
    const notifRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("notifications")
      .doc();

    batch.set(notifRef, {
      businessId,
      type: "ORDER_STATUS_CHANGED",
      title: `Orden #${folio} actualizada`,
      message: `El estado de la orden para ${customerName} cambió a "${newStatus}".`,
      link: `/admin/service-orders/${orderId}`,
      createdAt: Date.now(),
      isRead: false,
      read: false,
    });

    // 3. Customer message copy
    const customerMessage =
      newStatus === "LISTO"
        ? `¡Hola ${customerName}! Tu equipo de la orden ${folio} en ${businessName} está LISTO para entrega. Consulta tu nota aquí: ${trackingUrl}`
        : newStatus === "ENTREGADO"
        ? `Gracias por tu preferencia ${customerName}. Tu orden ${folio} en ${businessName} fue entregada. Tu garantía digital está activa: ${trackingUrl}`
        : `Hola ${customerName}, tu orden ${folio} en ${businessName} ahora está en estado: ${newStatus}. Seguimiento: ${trackingUrl}`;

    // 4. Customer In-App Notification in users/{uid}/notifications (consumed by Maat Mobile)
    if (customerUid) {
      const userNotifRef = db
        .collection("users")
        .doc(customerUid)
        .collection("notifications")
        .doc();

      const notifType =
        newStatus === "LISTO"
          ? "serviceReady"
          : newStatus === "ENTREGADO"
          ? "warrantyAlert"
          : "serviceEnding";

      batch.set(userNotifRef, {
        title:
          newStatus === "LISTO"
            ? `¡Tu orden ${folio} está lista!`
            : `Actualización de orden ${folio}`,
        body: customerMessage,
        type: notifType,
        createdAt: Date.now(),
        isRead: false,
        businessId,
        businessName,
        orderId,
        slug: businessSlug || null,
      });
    }

    // 5. Dispatch audit log
    const dispatchRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId)
      .collection("dispatches")
      .doc();

    let deliveryStatus = customerPhone ? "WHATSAPP_READY" : "IN_APP";

    // Optional real WhatsApp Cloud API dispatch when configured
    const waToken = process.env.WHATSAPP_CLOUD_API_TOKEN;
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (waToken && waPhoneId && customerPhone && afterData.consentWhatsApp !== false) {
      try {
        const cleanPhone = customerPhone.replace(/[^0-9]/g, "");
        if (cleanPhone.length >= 10) {
          const resp = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${waToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: cleanPhone,
              type: "text",
              text: { body: customerMessage },
            }),
          });
          if (resp.ok) deliveryStatus = "WHATSAPP_SENT";
        }
      } catch (waErr) {
        console.warn("WhatsApp dispatch skipped:", waErr);
      }
    }

    // Optional real Resend Email dispatch when configured
    const resendKey = process.env.RESEND_API_KEY;
    if (resendKey && customerEmail) {
      try {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || "MAAT Notificaciones <notificaciones@maat.app>",
            to: [customerEmail],
            subject: `${businessName}: Actualización de orden ${folio} (${newStatus})`,
            text: customerMessage,
          }),
        });
        if (resp.ok && deliveryStatus === "IN_APP") deliveryStatus = "EMAIL_SENT";
      } catch (mailErr) {
        console.warn("Email dispatch skipped:", mailErr);
      }
    }

    batch.set(dispatchRef, {
      orderId,
      folio,
      status: newStatus,
      customerName,
      customerPhone,
      customerEmail,
      message: customerMessage,
      trackingUrl,
      createdAt: FieldValue.serverTimestamp(),
      channel: deliveryStatus,
    });

    await batch.commit();

    // 6. FCM Push Notification to Customer Devices
    if (customerUid) {
      try {
        const [tokensSnap, legacyDevicesSnap] = await Promise.all([
          db.collection("users").doc(customerUid).collection("deviceTokens").limit(5).get(),
          db.collection("users").doc(customerUid).collection("devices").limit(5).get(),
        ]);

        const tokens = Array.from(
          new Set(
            [...tokensSnap.docs, ...legacyDevicesSnap.docs]
              .map((d) => d.data()?.token || d.data()?.fcmToken)
              .filter((t): t is string => typeof t === "string" && t.length > 0)
          )
        );

        if (tokens.length > 0) {
          await messaging.sendEachForMulticast({
            tokens,
            notification: {
              title: `${businessName} • Orden ${folio}`,
              body: `Tu servicio cambió a estado: ${newStatus}`,
            },
            data: {
              orderId,
              businessId,
              status: newStatus,
              trackingUrl,
            },
          });
        }
      } catch (fcmErr) {
        console.warn(`Error sending FCM push for order ${orderId}:`, fcmErr);
      }
    }
  }
);
