import { db } from './firebase';
import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  Timestamp,
  getDocs,
  limit,
  writeBatch,
  runTransaction,
} from 'firebase/firestore';
import { getCachedData, invalidateCache, updateCachedData } from './cache';

export type NotificationType = 'SALE' | 'LOW_STOCK' | 'NEW_CUSTOMER' | 'STAFF' | 'SYSTEM' | 'SERVICE_ORDER';

export interface AppNotification {
  id?: string;
  businessId: string;
  type: NotificationType;
  eventType?: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string | number;
  updatedAt?: string | number;
  link?: string;
  metadata?: any;
}

const NOTIFICATIONS_HIST_TTL_MS = 3 * 60 * 1000;
const ANONYMOUS_CUSTOMER_IDS = new Set(['anon', 'anonymous', 'guest', 'public']);

function sanitizeNotifKey(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function isDistinctCustomerId(customerId?: string | null): boolean {
  if (typeof customerId !== 'string') return false;
  const trimmed = customerId.trim().toLowerCase();
  return Boolean(trimmed) && !ANONYMOUS_CUSTOMER_IDS.has(trimmed);
}

export function extractConversationIdFromNotification(notification: AppNotification): string | null {
  const metaConvId = notification.metadata?.conversationId;
  if (typeof metaConvId === 'string' && metaConvId.trim()) {
    return metaConvId.trim();
  }
  if (typeof notification.link === 'string' && notification.link.includes('conversationId=')) {
    const match = notification.link.match(/[?&]conversationId=([^&]+)/);
    if (match?.[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  return null;
}

export function buildChatMessageNotificationId(
  conversationId: string,
  customerId?: string | null
): string {
  return isDistinctCustomerId(customerId)
    ? `chat_msg_u_${sanitizeNotifKey(customerId!)}`
    : `chat_msg_c_${sanitizeNotifKey(conversationId)}`;
}

export function getChatMessageDedupeKey(notification: AppNotification): string | null {
  const eventType = notification.eventType || notification.metadata?.eventType;
  if (eventType !== 'CHAT_NEW_CUSTOMER_MESSAGE') {
    return null;
  }

  const rawCustomerId = notification.metadata?.customerId;
  if (isDistinctCustomerId(rawCustomerId)) {
    return `chat_msg_u:${String(rawCustomerId).trim()}`;
  }

  const convId = extractConversationIdFromNotification(notification);
  return convId ? `chat_msg_c:${convId}` : null;
}

export function deduplicateNotifications(list: AppNotification[]): AppNotification[] {
  const result: AppNotification[] = [];
  const indexByKey = new Map<string, number>();

  for (const item of list) {
    const dedupeKey = getChatMessageDedupeKey(item);
    if (!dedupeKey) {
      result.push(item);
      continue;
    }

    const existingIdx = indexByKey.get(dedupeKey);
    if (existingIdx === undefined) {
      indexByKey.set(dedupeKey, result.length);
      result.push(item);
    } else {
      const existingTs = Number(new Date(result[existingIdx].createdAt).getTime()) || 0;
      const incomingTs = Number(new Date(item.createdAt).getTime()) || 0;
      if (incomingTs > existingTs) {
        result[existingIdx] = item;
      }
    }
  }

  return result;
}

export const upsertChatMessageNotification = async (params: {
  businessId: string;
  conversationId: string;
  customerId?: string | null;
  title: string;
  message: string;
  targetUserId?: string | null;
}) => {
  const { businessId, conversationId, customerId, title, message, targetUserId } = params;
  if (!businessId || !conversationId) return;

  const docId = buildChatMessageNotificationId(conversationId, customerId);
  const docRef = doc(db, 'businesses', businessId, 'notifications', docId);
  const nowMs = Timestamp.now().toMillis();
  const safeBody = message.slice(0, 240);
  const link = `/admin/chat?conversationId=${conversationId}`;

  try {
    let nextUnreadCount = 1;
    try {
      nextUnreadCount = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const existingData = snap.exists() ? snap.data() : null;
        const prevUnread =
          existingData &&
          existingData.isRead === false &&
          typeof existingData.metadata?.unreadMessages === 'number'
            ? Number(existingData.metadata.unreadMessages)
            : 0;
        const nextCount = prevUnread + 1;
        tx.set(docRef, {
          businessId,
          type: 'SYSTEM',
          eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
          title,
          message: safeBody,
          isRead: false,
          createdAt: nowMs,
          updatedAt: nowMs,
          link,
          metadata: {
            conversationId,
            customerId: customerId || null,
            eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
            targetUserId: targetUserId || null,
            unreadMessages: nextCount,
          },
        });
        return nextCount;
      });
    } catch {
      await setDoc(docRef, {
        businessId,
        type: 'SYSTEM',
        eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
        title,
        message: safeBody,
        isRead: false,
        createdAt: nowMs,
        updatedAt: nowMs,
        link,
        metadata: {
          conversationId,
          customerId: customerId || null,
          eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
          targetUserId: targetUserId || null,
          unreadMessages: nextUnreadCount,
        },
      });
    }

    const nextItem: AppNotification = {
      id: docId,
      businessId,
      type: 'SYSTEM',
      eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
      title,
      message: safeBody,
      isRead: false,
      createdAt: nowMs,
      updatedAt: nowMs,
      link,
      metadata: {
        conversationId,
        customerId: customerId || null,
        eventType: 'CHAT_NEW_CUSTOMER_MESSAGE',
        targetUserId: targetUserId || null,
        unreadMessages: nextUnreadCount,
      },
    };
    const nextDedupeKey = getChatMessageDedupeKey(nextItem);

    updateCachedData<AppNotification[]>(`notifications_hist_${businessId}_100`, (list) => {
      const filtered = list.filter(
        (n) => n.id !== docId && (!nextDedupeKey || getChatMessageDedupeKey(n) !== nextDedupeKey)
      );
      return [nextItem, ...filtered].slice(0, 100);
    });
  } catch (error) {
    console.error('Error upserting chat notification:', error);
  }
};

export const markChatNotificationsAsRead = async (
  businessId: string,
  params: {
    notificationId?: string;
    conversationId?: string | null;
    customerId?: string | null;
  }
) => {
  if (!businessId) return;
  const { notificationId, conversationId, customerId } = params;

  try {
    const refsToUpdate = new Map<string, ReturnType<typeof doc>>();
    const deterministicIds = new Set<string>();

    if (conversationId || isDistinctCustomerId(customerId)) {
      deterministicIds.add(buildChatMessageNotificationId(conversationId || '', customerId));
    }
    if (notificationId) {
      deterministicIds.add(notificationId);
    }

    if (conversationId) {
      const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
      const convSnap = await getDocs(
        query(notificationsRef, where('metadata.conversationId', '==', conversationId), limit(30))
      );
      convSnap.docs.forEach((d) => {
        const data = d.data();
        const eventType = data?.eventType || data?.metadata?.eventType;
        if (data?.isRead === false && eventType === 'CHAT_NEW_CUSTOMER_MESSAGE') {
          refsToUpdate.set(d.id, d.ref);
        }
      });
    }

    await Promise.all(
      Array.from(deterministicIds).map(async (id) => {
        if (refsToUpdate.has(id)) return;
        const ref = doc(db, 'businesses', businessId, 'notifications', id);
        const snap = await getDoc(ref);
        if (snap.exists() && snap.data()?.isRead === false) {
          refsToUpdate.set(id, ref);
        }
      })
    );

    if (refsToUpdate.size > 0) {
      const batch = writeBatch(db);
      refsToUpdate.forEach((ref) => {
        batch.update(ref, {
          isRead: true,
          'metadata.unreadMessages': 0,
        });
      });
      await batch.commit();
    }

    updateCachedData<AppNotification[]>(`notifications_hist_${businessId}_100`, (list) =>
      list.map((n) => {
        const matchesId = (n.id && refsToUpdate.has(n.id)) || (n.id && deterministicIds.has(n.id));
        const matchesConv =
          conversationId &&
          extractConversationIdFromNotification(n) === conversationId &&
          (n.eventType || n.metadata?.eventType) === 'CHAT_NEW_CUSTOMER_MESSAGE';
        if (matchesId || matchesConv) {
          return {
            ...n,
            isRead: true,
            metadata: n.metadata ? { ...n.metadata, unreadMessages: 0 } : n.metadata,
          };
        }
        return n;
      })
    );
  } catch (error) {
    console.error('Error marking chat notifications as read:', error);
  }
};

export const createNotification = async (
  businessId: string,
  type: NotificationType,
  title: string,
  message: string,
  link?: string,
  metadata?: any
) => {
  if (!businessId) return;

  try {
    const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
    const createdAt = Timestamp.now().toMillis();
    const docRef = await addDoc(notificationsRef, {
      businessId,
      type,
      title,
      message,
      isRead: false,
      createdAt,
      link: link || null,
      metadata: metadata || null,
    });
    updateCachedData<AppNotification[]>(`notifications_hist_${businessId}_100`, (list) => [
      {
        id: docRef.id,
        businessId,
        type,
        title,
        message,
        isRead: false,
        createdAt,
        link: link || undefined,
        metadata: metadata || undefined,
      },
      ...list,
    ].slice(0, 100));
  } catch (error) {
    console.error('Error creating notification:', error);
  }
};

export const subscribeToNotifications = (
  businessId: string,
  callback: (notifications: AppNotification[]) => void,
  maxLimit = 15
) => {
  if (!businessId) {
    callback([]);
    return () => {};
  }

  const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
  const q = query(
    notificationsRef,
    where('isRead', '==', false),
    orderBy('createdAt', 'desc'),
    limit(maxLimit)
  );

  return onSnapshot(q, (snapshot) => {
    const notifications: AppNotification[] = [];
    snapshot.forEach((d) => {
      notifications.push({ id: d.id, ...d.data() } as AppNotification);
    });
    callback(deduplicateNotifications(notifications));
  });
};

export const getNotificationsHistory = async (
  businessId: string,
  maxLimit = 100
): Promise<AppNotification[]> => {
  if (!businessId) return [];
  return getCachedData(
    `notifications_hist_${businessId}_${maxLimit}`,
    async () => {
      const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
      const q = query(notificationsRef, orderBy('createdAt', 'desc'), limit(maxLimit));
      const snap = await getDocs(q);
      const raw = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as AppNotification[];
      return deduplicateNotifications(raw);
    },
    NOTIFICATIONS_HIST_TTL_MS
  );
};

export const markNotificationAsRead = async (
  businessId: string,
  notificationId: string,
  notification?: AppNotification
) => {
  try {
    if (notification && getChatMessageDedupeKey(notification)) {
      await markChatNotificationsAsRead(businessId, {
        notificationId,
        conversationId: extractConversationIdFromNotification(notification),
        customerId: notification.metadata?.customerId,
      });
      return;
    }

    const docRef = doc(db, 'businesses', businessId, 'notifications', notificationId);
    await updateDoc(docRef, { isRead: true });
    updateCachedData<AppNotification[]>(`notifications_hist_${businessId}_100`, (list) =>
      list.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
  } catch (error) {
    console.error('Error marking notification as read:', error);
  }
};

export const deleteNotification = async (businessId: string, notificationId: string) => {
  try {
    const docRef = doc(db, 'businesses', businessId, 'notifications', notificationId);
    await deleteDoc(docRef);
    updateCachedData<AppNotification[]>(`notifications_hist_${businessId}_100`, (list) =>
      list.filter((n) => n.id !== notificationId)
    );
  } catch (error) {
    console.error('Error deleting notification:', error);
  }
};

export const markAllNotificationsAsRead = async (businessId: string) => {
  try {
    const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
    const q = query(notificationsRef, where('isRead', '==', false), limit(100));
    const snapshot = await getDocs(q);

    if (snapshot.empty) return;

    const batch = writeBatch(db);
    snapshot.docs.forEach((d) => {
      batch.update(d.ref, { isRead: true });
    });
    await batch.commit();
    const updated = updateCachedData<AppNotification[]>(
      `notifications_hist_${businessId}_100`,
      (list) => list.map((n) => ({ ...n, isRead: true }))
    );
    if (!updated) {
      invalidateCache(`notifications_hist_${businessId}`);
    }
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
  }
};
