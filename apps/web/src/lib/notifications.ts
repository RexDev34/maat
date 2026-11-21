import { db } from './firebase';
import { collection, addDoc, query, where, orderBy, onSnapshot, doc, updateDoc, Timestamp, getDocs, limit, writeBatch } from 'firebase/firestore';

export type NotificationType = 'SALE' | 'LOW_STOCK' | 'NEW_CUSTOMER' | 'STAFF' | 'SYSTEM' | 'SERVICE_ORDER';

export interface AppNotification {
  id?: string;
  businessId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string | number;
  link?: string;
  metadata?: any;
}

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
    await addDoc(notificationsRef, {
      businessId,
      type,
      title,
      message,
      isRead: false,
      createdAt: Timestamp.now().toMillis(),
      link: link || null,
      metadata: metadata || null
    });
  } catch (error) {
    console.error("Error creating notification:", error);
  }
};

export const subscribeToNotifications = (
  businessId: string,
  callback: (notifications: AppNotification[]) => void,
  maxLimit = 30
) => {
  if (!businessId) {
    callback([]);
    return () => {};
  }
  
  const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
  const q = query(
    notificationsRef, 
    orderBy('createdAt', 'desc'),
    limit(maxLimit)
  );
  
  return onSnapshot(q, (snapshot) => {
    const notifications: AppNotification[] = [];
    snapshot.forEach((doc) => {
      notifications.push({ id: doc.id, ...doc.data() } as AppNotification);
    });
    callback(notifications); 
  });
};

export const markNotificationAsRead = async (businessId: string, notificationId: string) => {
  try {
    const docRef = doc(db, 'businesses', businessId, 'notifications', notificationId);
    await updateDoc(docRef, { isRead: true });
  } catch (error) {
    console.error("Error marking notification as read:", error);
  }
};

export const markAllNotificationsAsRead = async (businessId: string) => {
  try {
    const notificationsRef = collection(db, 'businesses', businessId, 'notifications');
    const q = query(notificationsRef, where('isRead', '==', false), limit(100));
    const snapshot = await getDocs(q);
    
    if (snapshot.empty) return;

    const batch = writeBatch(db);
    snapshot.docs.forEach(d => {
      batch.update(d.ref, { isRead: true });
    });
    await batch.commit();
  } catch (error) {
    console.error("Error marking all notifications as read:", error);
  }
};
