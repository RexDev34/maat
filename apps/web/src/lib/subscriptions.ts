import { db } from './firebase';
import { collection, doc, getDoc, getCountFromServer, updateDoc, serverTimestamp } from 'firebase/firestore';
import { getCachedData, invalidateCache } from './cache';

export type PlanType = 'TRIAL' | 'FREE' | 'PRO' | 'ENTERPRISE';

export interface PlanLimits {
  businesses: number;
  products: number;
  services: number;
  customers: number;
  suppliers: number;
  categories: number;
  staff: number;
  expenses: number;
  aiChatEnabled: boolean;
  adminCopilotEnabled: boolean;
  customInstructionsAllowed: boolean;
  monthlyAiReplies: number;
  monthlyCopilotRequests: number;
  maxActiveConversations: number;
  maxKnowledgeEntries: number;
  isUnlimited: boolean;
}

export const PLAN_LIMITS: Record<PlanType, PlanLimits> = {
  FREE: {
    businesses: 1,
    products: 20,
    services: 5,
    customers: 10,
    suppliers: 10,
    categories: 10,
    staff: 1,
    expenses: 30,
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    customInstructionsAllowed: false,
    monthlyAiReplies: 100,
    monthlyCopilotRequests: 50,
    maxActiveConversations: 25,
    maxKnowledgeEntries: 10,
    isUnlimited: false,
  },
  PRO: {
    businesses: 5,
    products: Infinity,
    services: Infinity,
    customers: Infinity,
    suppliers: Infinity,
    categories: Infinity,
    staff: 25,
    expenses: Infinity,
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 5000,
    monthlyCopilotRequests: 2500,
    maxActiveConversations: 2000,
    maxKnowledgeEntries: 250,
    isUnlimited: false,
  },
  TRIAL: {
    businesses: 5,
    products: Infinity,
    services: Infinity,
    customers: Infinity,
    suppliers: Infinity,
    categories: Infinity,
    staff: 25,
    expenses: Infinity,
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 500,
    monthlyCopilotRequests: 250,
    maxActiveConversations: 150,
    maxKnowledgeEntries: 50,
    isUnlimited: false,
  },
  ENTERPRISE: {
    businesses: Infinity,
    products: Infinity,
    services: Infinity,
    customers: Infinity,
    suppliers: Infinity,
    categories: Infinity,
    staff: Infinity,
    expenses: Infinity,
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 100000,
    monthlyCopilotRequests: 50000,
    maxActiveConversations: 100000,
    maxKnowledgeEntries: 5000,
    isUnlimited: true,
  },
};

export interface SubscriptionInfo {
  plan: PlanType;
  status: string;
  trialStartDate?: Date;
}

export const getActivePlan = async (businessId: string): Promise<PlanType> => {
  if (!businessId) return 'FREE';

  return getCachedData(`active_plan_${businessId}`, async () => {
    try {
      const businessDoc = await getDoc(doc(db, 'businesses', businessId));
      if (!businessDoc.exists()) return 'FREE';

      const data = businessDoc.data();
      let plan = ((data.plan as string)?.toUpperCase() as PlanType) || 'FREE';

      if ((plan as any) === 'FREEMIUM') plan = 'FREE';

      if (plan === 'TRIAL') {
        const trialStartDate = data.trialStartDate?.toDate() || data.createdAt?.toDate();
        if (trialStartDate) {
          const daysPassed =
            (new Date().getTime() - trialStartDate.getTime()) / (1000 * 3600 * 24);
          if (daysPassed > 7) {
            plan = 'FREE';
          }
        } else {
          plan = 'FREE';
        }
      }

      return PLAN_LIMITS[plan] ? plan : 'FREE';
    } catch (err) {
      console.error('Error getting active plan', err);
      return 'FREE';
    }
  }, 10 * 60 * 1000); // 10 minutes cache
};

export type ResourceType = 'products' | 'services' | 'customers' | 'staff';

export const canCreate = async (
  businessId: string,
  resourceType: ResourceType
): Promise<boolean> => {
  const plan = await getActivePlan(businessId);
  const limits = PLAN_LIMITS[plan];

  if (limits.isUnlimited || limits[resourceType] === Infinity) {
    return true;
  }

  try {
    const collectionName = resourceType === 'staff' ? 'employees' : resourceType;
    const collRef = collection(db, `businesses/${businessId}/${collectionName}`);
    const snapshot = await getCountFromServer(collRef);
    const count = snapshot.data().count;

    return count < limits[resourceType];
  } catch (err) {
    console.error(`Error checking limit for ${resourceType}`, err);
    return false;
  }
};

export const getPlanEntitlements = async (
  businessId: string
): Promise<{ plan: PlanType; limits: PlanLimits }> => {
  const plan = await getActivePlan(businessId);
  return {
    plan,
    limits: PLAN_LIMITS[plan] || PLAN_LIMITS.FREE,
  };
};

export const upgradePlan = async (businessId: string, newPlan: PlanType): Promise<void> => {
  if (!businessId) throw new Error('Business ID is required');

  const businessRef = doc(db, 'businesses', businessId);
  const businessDoc = await getDoc(businessRef);

  if (!businessDoc.exists()) {
    throw new Error('Business not found');
  }

  await updateDoc(businessRef, {
    plan: newPlan,
    updatedAt: serverTimestamp(),
  });

  invalidateCache(`active_plan_${businessId}`);
};
