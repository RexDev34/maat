import { onCall } from "firebase-functions/v2/https";
import { ChatNotificationEventType } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, messaging, paths, Timestamp } from "../shared/firestore";
import { getServerCached } from "../shared/cache";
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

const ANONYMOUS_CUSTOMER_IDS = new Set(["anon", "anonymous", "guest", "public"]);

function sanitizeNotifKey(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
}

function isDistinctCustomerId(customerId?: string | null): boolean {
  if (typeof customerId !== "string") return false;
  const trimmed = customerId.trim().toLowerCase();
  return Boolean(trimmed) && !ANONYMOUS_CUSTOMER_IDS.has(trimmed);
}

function buildChatNotificationDocId(
  eventType: ChatNotificationEventType,
  conversationId: string,
  customerId?: string | null
): string | null {
  if (eventType === "CHAT_NEW_CUSTOMER_MESSAGE") {
    return isDistinctCustomerId(customerId)
      ? `chat_msg_u_${sanitizeNotifKey(customerId!)}`
      : `chat_msg_c_${sanitizeNotifKey(conversationId)}`;
  }
  if (eventType === "CHAT_HUMAN_ASSISTANCE_REQUESTED") {
    return `chat_handoff_${sanitizeNotifKey(conversationId)}`;
  }
  return null;
}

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
  customerId?: string | null;
}): Promise<void> {
  const {
    businessId,
    conversationId,
    eventType,
    title,
    body,
    targetAudience,
    targetUserId,
    customerId,
  } = params;

  const safeBody = body.slice(0, 240);

  // 1. Write in-app notification for business staff dashboard when targeting staff or assigned admin
  if (targetAudience === "BUSINESS_STAFF" || targetAudience === "ASSIGNED_ADMIN") {
    const dedupeDocId = buildChatNotificationDocId(eventType, conversationId, customerId);
    const nowMs = Timestamp.now().toMillis();

    if (dedupeDocId) {
      const notifRef = paths.notifications(businessId).doc(dedupeDocId);
      await db.runTransaction(async (tx) => {
        const existingSnap = await tx.get(notifRef);
        const existingData = existingSnap.exists ? existingSnap.data() : null;
        const prevUnread =
          existingData &&
          existingData.isRead === false &&
          typeof existingData.metadata?.unreadMessages === "number"
            ? Number(existingData.metadata.unreadMessages)
            : 0;

        tx.set(notifRef, {
          businessId,
          type: "SYSTEM",
          eventType,
          title,
          message: safeBody,
          isRead: false,
          createdAt: nowMs,
          updatedAt: nowMs,
          link: `/admin/chat?conversationId=${conversationId}`,
          metadata: {
            conversationId,
            customerId: customerId || null,
            eventType,
            targetUserId: targetUserId || null,
            unreadMessages: prevUnread + 1,
          },
        });
      });

      if (eventType === "CHAT_NEW_CUSTOMER_MESSAGE") {
        try {
          const legacySnap = await paths
            .notifications(businessId)
            .where("metadata.conversationId", "==", conversationId)
            .limit(20)
            .get();
          const batch = db.batch();
          let deletedCount = 0;
          legacySnap.docs.forEach((docSnap) => {
            if (docSnap.id === dedupeDocId) return;
            const docData = docSnap.data();
            const docEventType = docData?.eventType || docData?.metadata?.eventType;
            if (docEventType === "CHAT_NEW_CUSTOMER_MESSAGE") {
              batch.delete(docSnap.ref);
              deletedCount++;
            }
          });
          if (deletedCount > 0) {
            await batch.commit();
          }
        } catch (cleanupErr) {
          console.warn("Legacy chat notification cleanup warning:", cleanupErr);
        }
      }
    } else {
      await paths.notifications(businessId).add({
        businessId,
        type: "SYSTEM",
        eventType,
        title,
        message: safeBody,
        isRead: false,
        createdAt: nowMs,
        link: `/admin/chat?conversationId=${conversationId}`,
        metadata: {
          conversationId,
          eventType,
          targetUserId: targetUserId || null,
        },
      });
    }
  }

  // 2. Collect FCM tokens for target recipient(s)
  const recipientUids = new Set<string>();

  if (targetAudience === "CUSTOMER" || targetAudience === "ASSIGNED_ADMIN") {
    if (targetUserId) {
      recipientUids.add(targetUserId);
    }
  } else if (targetAudience === "BUSINESS_STAFF") {
    const staffUids = await getServerCached<string[]>(
      `biz_staff_uids:${businessId}`,
      async () => {
        const uids = new Set<string>();
        const [bizSnap, membersSnap] = await Promise.all([
          paths.business(businessId).get(),
          paths
            .businessMembers()
            .where("businessId", "==", businessId)
            .where("status", "==", "active")
            .get(),
        ]);
        if (bizSnap.exists && bizSnap.data()?.ownerId) {
          uids.add(String(bizSnap.data()?.ownerId));
        }
        membersSnap.docs.forEach((d) => {
          const uid = d.data().userId;
          if (typeof uid === "string" && uid) {
            uids.add(uid);
          }
        });
        return Array.from(uids);
      },
      2 * 60_000
    );
    staffUids.forEach((uid) => recipientUids.add(uid));
  }

  if (recipientUids.size === 0) return;

  const tokenSnaps = await Promise.all(
    Array.from(recipientUids).map((uid) => paths.userDeviceTokens(uid).get())
  );

  const tokens: string[] = [];
  for (const tokenSnap of tokenSnaps) {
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
