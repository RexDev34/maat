import { db } from "./firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";
import { getCachedData, peekCachedData, setCachedData, updateCachedData } from "./cache";
import { evaluateBusinessHoursStatus, formatBusinessHoursSummary } from "@maat/core";

export interface PublicBusiness {
  id: string;
  businessId?: string;
  name: string;
  slug: string;
  description?: string;
  logoUrl?: string;
  bannerUrl?: string;
  businessTypeId?: string;
  businessTypeName?: string;
  address?: string;
  city?: string;
  state?: string;
  phone?: string;
  whatsapp?: string;
  location?: {
    address?: string;
    city?: string;
    state?: string;
    lat?: number;
    lng?: number;
  };
  hours?: Record<string, { open: string; close: string; closed?: boolean }>;
  businessHours?: string;
  timeZone?: string;
  contact?: {
    phones?: string[];
    whatsapp?: string;
    email?: string;
  };
  ratingAverage?: number;
  /** Marca "Hecho con MAAT" (solo plan Free); la escribe el servidor en publicProfiles. */
  brandingWatermark?: boolean;
  reviewCount?: number;
  isPublic?: boolean;
  isOpenNow?: boolean;
}

export function getBusinessLiveOpenStatus(
  business: Pick<PublicBusiness, "hours" | "timeZone" | "isOpenNow">
): {
  isOpen: boolean;
  isClosedDay: boolean;
  todayOpen?: string;
  todayClose?: string;
  summary?: string;
} {
  const evaluated = evaluateBusinessHoursStatus(business.hours, business.timeZone);
  const summary = formatBusinessHoursSummary(business.hours) || undefined;
  if (evaluated) {
    return {
      isOpen: evaluated.isOpen,
      isClosedDay: evaluated.isClosedDay,
      todayOpen: evaluated.todayOpen,
      todayClose: evaluated.todayClose,
      summary,
    };
  }
  return {
    isOpen: business.isOpenNow !== false,
    isClosedDay: business.isOpenNow === false,
    summary,
  };
}

export interface PublicProduct {
  id: string;
  name: string;
  sku: string;
  description?: string;
  price: number;
  stock?: number;
  available?: boolean;
  category: string;
  imageUrl?: string;
  isActive: boolean;
  attributes?: Record<string, any>;
}

export interface PublicService {
  id: string;
  name: string;
  description?: string;
  price: number;
  durationMin?: number;
  isPublic: boolean;
  imageUrl?: string;
}

export interface PublicReview {
  id: string;
  businessId: string;
  orderId?: string | null;
  authorName: string;
  rating: number;
  tags?: string[];
  comment: string;
  isVerifiedCustomer: boolean;
  serviceOrProductAcquired?: string | null;
  ownerReply?: string | null;
  ownerReplyAt?: Date | null;
  createdAt?: Date;
}

const MARKETPLACE_TTL_MS = 10 * 60 * 1000;
const PUBLIC_PRODUCTS_TTL_MS = 5 * 60 * 1000;
const PUBLIC_REVIEWS_TTL_MS = 5 * 60 * 1000;

function normalizeBusinessDoc(id: string, data: Record<string, any>): PublicBusiness {
  return {
    id: data.businessId || id,
    businessId: data.businessId || id,
    name: data.name || "Comercio MAAT",
    slug: data.slug || id,
    description: data.description || "",
    logoUrl: data.logoUrl || data.logo || undefined,
    bannerUrl: data.bannerUrl || data.banner || undefined,
    businessTypeId: data.businessTypeId || data.nicheId || "general",
    businessTypeName: data.businessTypeName || data.nicheName || "Comercio Local",
    address: data.address || data.location?.address || "",
    city: data.city || data.location?.city || "",
    state: data.state || data.location?.state || "",
    phone: data.phone || data.contact?.phones?.[0] || undefined,
    whatsapp: data.whatsapp || data.contact?.whatsapp || undefined,
    location: {
      address: data.address || data.location?.address || "",
      city: data.city || data.location?.city || "",
      state: data.state || data.location?.state || "",
      lat: data.lat ?? data.location?.lat,
      lng: data.lng ?? data.location?.lng,
    },
    hours: data.hours || undefined,
    businessHours: data.businessHours || formatBusinessHoursSummary(data.hours) || undefined,
    timeZone: data.timeZone || undefined,
    contact: {
      phones: data.contact?.phones || (data.phone ? [data.phone] : []),
      whatsapp: data.whatsapp || data.contact?.whatsapp,
      email: data.contact?.email || data.email,
    },
    ratingAverage: typeof data.ratingAverage === "number" ? data.ratingAverage : 5.0,
    brandingWatermark: data.brandingWatermark !== false,
    reviewCount: typeof data.reviewCount === "number" ? data.reviewCount : data.ratingCount || 0,
    isPublic: true,
    isOpenNow: (() => {
      const evaluated = evaluateBusinessHoursStatus(data.hours, data.timeZone);
      return evaluated ? evaluated.isOpen : data.isOpenNow !== false;
    })(),
  };
}

function parseDateSafe(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === "number") return new Date(val);
  if (typeof val.toDate === "function") return val.toDate();
  return new Date(val);
}

export async function getAllMarketplaceBusinesses(): Promise<PublicBusiness[]> {
  try {
    return await getCachedData(
      "marketplace_businesses_all",
      async () => {
        // Prefer CDN-cached public endpoint to share reads across all public visitors
        if (typeof window !== "undefined") {
          try {
            const res = await fetch("/api/public/marketplace", { cache: "default" });
            if (res.ok) {
              const json = (await res.json()) as { items?: Array<Record<string, any>> };
              if (Array.isArray(json.items)) {
                return json.items.map((d) => normalizeBusinessDoc(String(d.id || d.slug || ""), d));
              }
            }
          } catch {
            // Fall through to direct Firestore read
          }
        }
        const profilesSnap = await getDocs(query(collection(db, "publicProfiles"), limit(100)));
        return profilesSnap.docs.map((d) => normalizeBusinessDoc(d.id, d.data()));
      },
      MARKETPLACE_TTL_MS,
      false,
      { storage: "local" }
    );
  } catch (err) {
    console.warn("Error consultando marketplace en Firestore:", err);
    return [];
  }
}

export function filterMarketplaceBusinesses(
  businesses: PublicBusiness[],
  nicheFilter?: string,
  searchQuery?: string
): PublicBusiness[] {
  const q = (searchQuery || "").trim().toLowerCase();
  return businesses.filter((b) => {
    const matchesNiche =
      !nicheFilter ||
      nicheFilter === "all" ||
      b.businessTypeId === nicheFilter ||
      b.businessTypeName?.toLowerCase().includes(nicheFilter.toLowerCase());

    const matchesSearch =
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.description?.toLowerCase().includes(q) ||
      b.location?.city?.toLowerCase().includes(q) ||
      b.businessTypeName?.toLowerCase().includes(q);

    return matchesNiche && matchesSearch;
  });
}

export async function getMarketplaceBusinesses(
  nicheFilter?: string,
  searchQuery?: string
): Promise<PublicBusiness[]> {
  const businesses = await getAllMarketplaceBusinesses();
  return filterMarketplaceBusinesses(businesses, nicheFilter, searchQuery);
}

export interface PublicStorefrontBundle {
  profile: PublicBusiness;
  products: PublicProduct[];
  services: PublicService[];
  reviews: PublicReview[];
}

function normalizePublicProduct(id: string, data: Record<string, any>): PublicProduct {
  const pricePesos =
    typeof data.pricePesos === "number"
      ? data.pricePesos
      : typeof data.priceMin === "number"
      ? data.priceMin / 100
      : Number(data.price || 0);
  return {
    id,
    name: data.name || "",
    sku: data.sku || "",
    description: data.description || "",
    price: pricePesos,
    available: data.available !== false,
    stock: data.available !== false ? 1 : 0,
    category: data.category || data.brand || "General",
    imageUrl:
      Array.isArray(data.images) && data.images.length > 0 ? data.images[0] : data.imageUrl,
    isActive: true,
    attributes: data.attributes || {},
  };
}

function normalizePublicService(id: string, data: Record<string, any>): PublicService {
  const pricePesos =
    typeof data.pricePesos === "number"
      ? data.pricePesos
      : typeof data.price === "number"
      ? data.price / 100
      : 0;
  return {
    id,
    name: data.name || "",
    description: data.description || "",
    price: pricePesos,
    durationMin: data.durationMin || 60,
    isPublic: true,
    imageUrl: data.imageUrl,
  };
}

function normalizePublicReview(
  businessId: string,
  id: string,
  data: Record<string, any>
): PublicReview {
  return {
    id,
    businessId,
    orderId: data.orderId || null,
    authorName: data.authorName || "Cliente",
    rating: Number(data.rating || 5),
    tags: Array.isArray(data.tags) ? data.tags : [],
    comment: data.comment || "",
    isVerifiedCustomer: Boolean(data.isVerifiedCustomer),
    serviceOrProductAcquired: data.serviceOrProductAcquired || null,
    ownerReply: data.ownerReply || null,
    ownerReplyAt: data.ownerReplyAt ? parseDateSafe(data.ownerReplyAt) : null,
    createdAt: data.createdAt ? parseDateSafe(data.createdAt) : new Date(),
  };
}

/**
 * Loads the complete public storefront bundle (profile, products, services, reviews)
 * through the CDN-cached `/api/public/store/[slug]` endpoint, priming local caches
 * so tab switches cost 0 extra Firestore reads. Falls back cleanly to direct Firestore reads.
 */
export async function getPublicStorefrontBundle(
  slugOrId: string
): Promise<PublicStorefrontBundle | null> {
  if (!slugOrId) return null;

  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/public/store/${encodeURIComponent(slugOrId)}`, {
        cache: "default",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          profile?: Record<string, any>;
          products?: Array<Record<string, any>>;
          services?: Array<Record<string, any>>;
          reviews?: Array<Record<string, any>>;
        };
        if (json.profile) {
          const profile = normalizeBusinessDoc(
            String(json.profile.id || slugOrId),
            json.profile
          );
          const products = Array.isArray(json.products)
            ? json.products.map((d) => normalizePublicProduct(String(d.id || ""), d))
            : [];
          const services = Array.isArray(json.services)
            ? json.services.map((d) => normalizePublicService(String(d.id || ""), d))
            : [];
          const reviews = Array.isArray(json.reviews)
            ? json.reviews.map((d) => normalizePublicReview(profile.id, String(d.id || ""), d))
            : [];

          setCachedData(`public_profile_${slugOrId}`, profile, { storage: "local" });
          setCachedData(`public_products_${profile.id}`, products, { storage: "local" });
          setCachedData(`public_services_${profile.id}`, services, { storage: "local" });
          setCachedData(`public_reviews_${profile.id}`, reviews, { storage: "local" });

          return { profile, products, services, reviews };
        }
      }
    } catch {
      // Fallback to direct Firestore calls below
    }
  }

  const profile = await getPublicBusinessProfile(slugOrId);
  if (!profile) return null;
  const products = await getPublicProducts(profile.id);
  return { profile, products, services: [], reviews: [] };
}

export async function getPublicBusinessProfile(slugOrId: string): Promise<PublicBusiness | null> {
  if (!slugOrId) return null;

  const cachedMarketplace = peekCachedData<PublicBusiness[]>(
    "marketplace_businesses_all",
    MARKETPLACE_TTL_MS,
    { storage: "local" }
  );
  const fromList = cachedMarketplace?.find(
    (b) => b.slug === slugOrId || b.id === slugOrId
  );
  if (fromList) {
    return fromList;
  }

  try {
    return await getCachedData(
      `public_profile_${slugOrId}`,
      async () => {
        const profileDoc = await getDoc(doc(db, "publicProfiles", slugOrId));
        if (profileDoc.exists()) {
          return normalizeBusinessDoc(profileDoc.id, profileDoc.data());
        }

        const byIdQuery = query(
          collection(db, "publicProfiles"),
          where("businessId", "==", slugOrId),
          limit(1)
        );
        const byIdSnap = await getDocs(byIdQuery);
        if (!byIdSnap.empty) {
          const d = byIdSnap.docs[0];
          return normalizeBusinessDoc(d.id, d.data());
        }
        return null;
      },
      MARKETPLACE_TTL_MS,
      false,
      { storage: "local" }
    );
  } catch (err) {
    console.warn("Error leyendo perfil público del negocio:", err);
    return null;
  }
}

export async function getPublicProducts(businessId: string): Promise<PublicProduct[]> {
  if (!businessId) return [];
  try {
    return await getCachedData(
      `public_products_${businessId}`,
      async () => {
        const publicSnap = await getDocs(
          query(collection(db, `publicCatalog/${businessId}/items`), limit(100))
        );
        if (publicSnap.empty) return [];

        return publicSnap.docs.map((d) => {
          const data = d.data();
          const pricePesos =
            typeof data.pricePesos === "number"
              ? data.pricePesos
              : typeof data.priceMin === "number"
              ? data.priceMin / 100
              : Number(data.price || 0);
          return {
            id: d.id,
            name: data.name || "",
            sku: data.sku || "",
            description: data.description || "",
            price: pricePesos,
            available: data.available !== false,
            stock: data.available !== false ? 1 : 0,
            category: data.category || data.brand || "General",
            imageUrl: Array.isArray(data.images) && data.images.length > 0 ? data.images[0] : data.imageUrl,
            isActive: true,
            attributes: data.attributes || {},
          };
        });
      },
      PUBLIC_PRODUCTS_TTL_MS,
      false,
      { storage: "local" }
    );
  } catch (err) {
    console.warn("Error al cargar productos públicos:", err);
    return [];
  }
}

export async function getPublicServices(businessId: string): Promise<PublicService[]> {
  if (!businessId) return [];
  try {
    return await getCachedData(
      `public_services_${businessId}`,
      async () => {
        const publicSnap = await getDocs(
          query(collection(db, `publicCatalog/${businessId}/services`), limit(50))
        );
        if (!publicSnap.empty) {
          return publicSnap.docs.map((d) => {
            const data = d.data();
            const pricePesos =
              typeof data.pricePesos === "number"
                ? data.pricePesos
                : typeof data.price === "number"
                ? data.price / 100
                : 0;
            return {
              id: d.id,
              name: data.name || "",
              description: data.description || "",
              price: pricePesos,
              durationMin: data.durationMin || 60,
              isPublic: true,
              imageUrl: data.imageUrl,
            };
          });
        }

        const q = query(
          collection(db, `businesses/${businessId}/services`),
          where("isPublic", "==", true),
          limit(50)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as PublicService[];
      },
      MARKETPLACE_TTL_MS,
      false,
      { storage: "local" }
    );
  } catch (err) {
    console.warn("Error al cargar servicios públicos:", err);
    return [];
  }
}

export async function getPublicReviews(businessId: string): Promise<PublicReview[]> {
  if (!businessId) return [];
  try {
    return await getCachedData(
      `public_reviews_${businessId}`,
      async () => {
        const q = query(
          collection(db, `businesses/${businessId}/reviews`),
          orderBy("createdAt", "desc"),
          limit(30)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            businessId,
            orderId: data.orderId || null,
            authorName: data.authorName || "Cliente",
            rating: Number(data.rating || 5),
            tags: Array.isArray(data.tags) ? data.tags : [],
            comment: data.comment || "",
            isVerifiedCustomer: Boolean(data.isVerifiedCustomer),
            serviceOrProductAcquired: data.serviceOrProductAcquired || null,
            ownerReply: data.ownerReply || null,
            ownerReplyAt: data.ownerReplyAt ? parseDateSafe(data.ownerReplyAt) : null,
            createdAt: parseDateSafe(data.createdAt),
          };
        });
      },
      PUBLIC_REVIEWS_TTL_MS
    );
  } catch (err) {
    console.warn("Error cargando reseñas:", err);
    return [];
  }
}

export function patchPublicReviewReply(
  businessId: string,
  reviewId: string,
  ownerReply: string,
  ownerReplyAt: Date = new Date()
): void {
  updateCachedData<PublicReview[]>(`public_reviews_${businessId}`, (list) =>
    list.map((rev) =>
      rev.id === reviewId ? { ...rev, ownerReply, ownerReplyAt } : rev
    )
  );
}
