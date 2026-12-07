import { db } from './firebase';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { getBusinessRawDoc } from './business';
import { getCachedData, peekCachedData } from './cache';

export type PlanType = 'TRIAL' | 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';

export const STRIPE_PLAN_PRICES: Record<'STARTER' | 'PRO' | 'ENTERPRISE', string> = {
  STARTER: process.env.NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID || 'price_1Ugwhh5OwJhTlNBlJJBKetke',
  PRO: process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID || 'price_1Ugwhj5OwJhTlNBl4EfyJoZN',
  ENTERPRISE: process.env.NEXT_PUBLIC_STRIPE_ENTERPRISE_PRICE_ID || 'price_1Ugwhm5OwJhTlNBlA8X5sGA1',
};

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
  STARTER: {
    businesses: 1,
    products: 200,
    services: 50,
    customers: 250,
    suppliers: 50,
    categories: 30,
    staff: 2,
    expenses: 200,
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    customInstructionsAllowed: false,
    monthlyAiReplies: 500,
    monthlyCopilotRequests: 200,
    maxActiveConversations: 150,
    maxKnowledgeEntries: 50,
    isUnlimited: false,
  },
  PRO: {
    businesses: 5,
    products: Infinity,
    services: Infinity,
    customers: Infinity,
    suppliers: Infinity,
    categories: Infinity,
    staff: 10,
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

function toDateSafe(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val?.toDate === 'function') return val.toDate();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const getActivePlan = async (businessId: string): Promise<PlanType> => {
  if (!businessId) return 'FREE';

  try {
    const data = await getBusinessRawDoc(businessId);
    if (!data) return 'FREE';

    let plan = ((data.plan as string)?.toUpperCase() as PlanType) || 'FREE';
    if ((plan as any) === 'FREEMIUM') plan = 'FREE';

    if (plan === 'TRIAL') {
      const trialStartDate = toDateSafe(data.trialStartDate) || toDateSafe(data.createdAt);
      if (trialStartDate) {
        const daysPassed =
          (Date.now() - trialStartDate.getTime()) / (1000 * 3600 * 24);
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
};

export type ResourceType = 'products' | 'services' | 'customers' | 'staff';

const RESOURCE_CACHE_PREFIX: Record<ResourceType, string> = {
  products: 'products_',
  services: 'services_',
  customers: 'customers_',
  staff: 'employees_',
};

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
    const cachedCollection = peekCachedData<any[]>(
      `${RESOURCE_CACHE_PREFIX[resourceType]}${businessId}`,
      10 * 60 * 1000
    );
    if (Array.isArray(cachedCollection)) {
      return cachedCollection.length < limits[resourceType];
    }

    const collectionName = resourceType === 'staff' ? 'employees' : resourceType;
    const count = await getCachedData(
      `count_${collectionName}_${businessId}`,
      async () => {
        const countQuery =
          resourceType === 'staff'
            ? query(collection(db, 'businessMembers'), where('businessId', '==', businessId))
            : collection(db, `businesses/${businessId}/${collectionName}`);
        const snapshot = await getCountFromServer(countQuery);
        return snapshot.data().count;
      },
      2 * 60 * 1000
    );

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

/**
 * Direct client-side plan mutations are disabled by Firestore Security Rules.
 * Plan upgrades MUST flow through verified Stripe Checkout (/api/checkout) and
 * authenticated Stripe Webhooks (/api/webhooks/stripe).
 */
export const upgradePlan = async (_businessId: string, _newPlan: PlanType): Promise<void> => {
  throw new Error(
    'Direct client-side plan upgrades are not permitted. Complete checkout via /api/checkout.'
  );
};
