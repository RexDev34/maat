import { onCall } from "firebase-functions/v2/https";
import { ChatNotificationEventType } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, messaging, paths, Timestamp } from "../shared/firestore";
import { verifyAuthenticated } from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";
import { invalidArgumentError } from "../shared/errors";

export const registerDeviceToken = onCall(CALLABLE_OPTIONS, async (request) => {
  const actor = verifyAuthenticated(request);
  const data = request.data || {};

  const token = requireNonEmptyString(data.token, "token", 1024);
  const platform = requireNonEmptyString(data.platform || "web", "platform", 32);
  const appVariant = requireNonEmptyString(data.appVariant || "admin", "appVariant", 32);

  if (!["web", "ios", "android", "flutter"].includes(platform)) {
    invalidArgumentError("Plataforma de dispositivo no soportada.");
  }

  if (!["admin", "customer"].includes(appVariant)) {
    invalidArgumentError("Variante de aplicacion invalida.");
  }

  const tokenId = Buffer.from(token).toString("base64url").slice(0, 64);
  const tokenRef = paths.userDeviceTokens(actor.uid).doc(tokenId);

  await tokenRef.set(
    {
      tokenId,
      userId: actor.uid,
      token,
      platform,
      appVariant,
      businessId: typeof data.businessId === "string" ? data.businessId : null,
      updatedAt: new Date(),
      createdAt: new Date(),
    },
    { merge: true }
  );

  return { registered: true, tokenId };
});

/**
 * Dispatches in-app notification and FCM push notifications to target users.
 * Never includes private administrator copilot content in customer notifications.
 */
export async function dispatchChatNotification(params: {
  businessId: string;
  conversationId: string;
  eventType: ChatNotificationEventType;
  title: string;
  body: string;
  targetAudience: "BUSINESS_STAFF" | "CUSTOMER" | "ASSIGNED_ADMIN";
  targetUserId?: string | null;
}): Promise<void> {
  const {
    businessId,
    conversationId,
    eventType,
    title,
    body,
    targetAudience,
    targetUserId,
  } = params;

  const safeBody = body.slice(0, 240);

  // 1. Write in-app notification for business staff dashboard when targeting staff or assigned admin
  if (targetAudience === "BUSINESS_STAFF" || targetAudience === "ASSIGNED_ADMIN") {
    await paths.notifications(businessId).add({
      businessId,
      type: "SYSTEM",
      eventType,
      title,
      message: safeBody,
      isRead: false,
      createdAt: Timestamp.now().toMillis(),
      link: `/admin/chat?conversationId=${conversationId}`,
      metadata: {
        conversationId,
        eventType,
        targetUserId: targetUserId || null,
      },
    });
  }

  // 2. Collect FCM tokens for target recipient(s)
  const recipientUids = new Set<string>();

  if (targetAudience === "CUSTOMER" || targetAudience === "ASSIGNED_ADMIN") {
    if (targetUserId) {
      recipientUids.add(targetUserId);
    }
  } else if (targetAudience === "BUSINESS_STAFF") {
    const [bizSnap, empSnap] = await Promise.all([
      paths.business(businessId).get(),
      paths.employees(businessId).get(),
    ]);
    if (bizSnap.exists && bizSnap.data()?.ownerId) {
      recipientUids.add(String(bizSnap.data()?.ownerId));
    }
    empSnap.docs.forEach((d) => {
      if (d.data().isActive !== false) {
        recipientUids.add(d.id);
      }
    });
  }

  if (recipientUids.size === 0) return;

  const tokens: string[] = [];
  for (const uid of recipientUids) {
    const tokenSnap = await paths.userDeviceTokens(uid).get();
    tokenSnap.docs.forEach((docSnap) => {
      const tokenData = docSnap.data();
      if (targetAudience === "CUSTOMER" && tokenData.appVariant !== "customer") {
        return;
      }
      if (typeof tokenData.token === "string" && tokenData.token.length > 10) {
        tokens.push(tokenData.token);
      }
    });
  }

  if (tokens.length === 0) return;

  try {
    await messaging.sendEachForMulticast({
      tokens: Array.from(new Set(tokens)).slice(0, 500),
      notification: {
        title,
        body: safeBody,
      },
      data: {
        businessId,
        conversationId,
        eventType,
        clickAction: `/admin/chat?conversationId=${conversationId}`,
      },
    });
  } catch (err) {
    // Non-fatal in local emulator or when FCM credentials are not active
    console.warn("FCM dispatch warning:", err);
  }
}

export async function getUserTokensCount(uid: string): Promise<number> {
  const snap = await db.collection("users").doc(uid).collection("deviceTokens").get();
  return snap.size;
}
