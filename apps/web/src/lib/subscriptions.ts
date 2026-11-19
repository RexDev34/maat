import { db } from './firebase';
import { collection, doc, getDoc, getCountFromServer } from 'firebase/firestore';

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
    isUnlimited: true,
  },
};

export interface SubscriptionInfo {
  plan: PlanType;
  status: string;
  trialStartDate?: Date;
}

// Retrieves the active plan, auto-falling back to FREE if TRIAL expired
export const getActivePlan = async (businessId: string): Promise<PlanType> => {
  if (!businessId) return 'FREE';
  
  try {
    const businessDoc = await getDoc(doc(db, 'businesses', businessId));
    if (!businessDoc.exists()) return 'FREE';

    const data = businessDoc.data();
    let plan = (data.plan as string)?.toUpperCase() as PlanType || 'FREE';
    
    // Map freemium to FREE
    if (plan === 'FREEMIUM' as any) plan = 'FREE';

    if (plan === 'TRIAL') {
      const trialStartDate = data.trialStartDate?.toDate() || data.createdAt?.toDate();
      if (trialStartDate) {
        const daysPassed = (new Date().getTime() - trialStartDate.getTime()) / (1000 * 3600 * 24);
        if (daysPassed > 7) {
          plan = 'FREE';
        }
      } else {
        plan = 'FREE'; // Fallback if no date exists
      }
    }

    return plan;
  } catch (err) {
    console.error("Error getting active plan", err);
    return 'FREE';
  }
};

export type ResourceType = 'products' | 'services' | 'customers' | 'staff'; // Extend as more collections are created

// Validates if a new resource can be created based on the business's current plan
export const canCreate = async (businessId: string, resourceType: ResourceType): Promise<boolean> => {
  const plan = await getActivePlan(businessId);
  const limits = PLAN_LIMITS[plan];
  
  if (limits.isUnlimited || limits[resourceType] === Infinity) {
    return true;
  }
  
  try {
    // We only have collections for products, services, customers, employees(staff) right now
    const collectionName = resourceType === 'staff' ? 'employees' : resourceType;
    const collRef = collection(db, `businesses/${businessId}/${collectionName}`);
    const snapshot = await getCountFromServer(collRef);
    const count = snapshot.data().count;
    
    return count < limits[resourceType];
  } catch (err) {
    console.error(`Error checking limit for ${resourceType}`, err);
    return false; // Safely deny creation on error
  }
};

export const upgradePlan = async (businessId: string, newPlan: PlanType): Promise<void> => {
  if (!businessId) throw new Error('Business ID is required');
  
  const businessRef = doc(db, 'businesses', businessId);
  const businessDoc = await getDoc(businessRef);
  
  if (!businessDoc.exists()) {
    throw new Error('Business not found');
  }

  // We only update via backend (e.g., Stripe Webhook) using firebase-admin in the API route, 
  // but if we were to do it client-side, it would look like this.
  // We'll expose this logic to be used by the server via firebase-admin later.
};

