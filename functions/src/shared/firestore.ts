import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getApps, initializeApp } from "firebase-admin/app";

if (!getApps().length) {
  initializeApp();
}

export const db = getFirestore();
export const messaging = getMessaging();
export { FieldValue, Timestamp };

export const paths = {
  business: (businessId: string) => db.collection("businesses").doc(businessId),
  aiConfig: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("aiConfig").doc("assistant"),
  aiKnowledge: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("aiKnowledge"),
  conversations: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("conversations"),
  conversation: (businessId: string, conversationId: string) =>
    db.collection("businesses").doc(businessId).collection("conversations").doc(conversationId),
  messages: (businessId: string, conversationId: string) =>
    db
      .collection("businesses")
      .doc(businessId)
      .collection("conversations")
      .doc(conversationId)
      .collection("messages"),
  adminSessions: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("adminSessions"),
  adminSession: (businessId: string, sessionId: string) =>
    db.collection("businesses").doc(businessId).collection("adminSessions").doc(sessionId),
  adminSessionMessages: (businessId: string, sessionId: string) =>
    db
      .collection("businesses")
      .doc(businessId)
      .collection("adminSessions")
      .doc(sessionId)
      .collection("messages"),
  aiUsage: (businessId: string, period: string) =>
    db.collection("businesses").doc(businessId).collection("aiUsage").doc(period),
  products: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("products"),
  services: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("services"),
  employees: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("employees"),
  members: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("members"),
  notifications: (businessId: string) =>
    db.collection("businesses").doc(businessId).collection("notifications"),
  businessMember: (businessId: string, uid: string) =>
    db.collection("businessMembers").doc(`${businessId}_${uid}`),
  supportAssignments: () => db.collection("supportAssignments"),
  userDeviceTokens: (uid: string) =>
    db.collection("users").doc(uid).collection("deviceTokens"),
};

export function getCurrentMonthPeriodKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `month:${year}-${month}`;
}
