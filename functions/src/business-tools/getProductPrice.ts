import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchCachedActiveProducts,
  sanitizePublicProduct,
  verifyToolContext,
} from "./catalogHelpers";

export const getProductPrice = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const productId = typeof data.productId === "string" ? data.productId.trim() : "";
  const queryText = typeof data.productName === "string" ? data.productName.trim() : "";
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    "getProductPrice"
  );

  if (productId) {
    const docSnap = await paths.products(businessId).doc(productId).get();
    if (!docSnap.exists || docSnap.data()?.isActive === false) {
      return {
        found: false,
        price: null,
        currency,
        message: "Producto no encontrado.",
      };
    }

    const summary = sanitizePublicProduct(docSnap.data() || {}, docSnap.id, currency);
    return {
      found: true,
      productId: summary.productId,
      name: summary.name,
      sku: summary.sku,
      price: summary.price,
      currency: summary.currency,
      inStock: summary.inStock,
      verifiedAt: new Date().toISOString(),
    };
  }

  if (queryText) {
    const products = await fetchCachedActiveProducts(businessId, currency);
    const lower = queryText.toLowerCase();
    const matches = products
      .filter(
        (s) =>
          s.name.toLowerCase().includes(lower) ||
          s.sku.toLowerCase().includes(lower)
      )
      .slice(0, 5)
      .map((s) => ({
        productId: s.productId,
        name: s.name,
        sku: s.sku,
        price: s.price,
        currency: s.currency,
        inStock: s.inStock,
      }));

    return {
      found: matches.length > 0,
      items: matches,
      verifiedAt: new Date().toISOString(),
    };
  }

  return {
    found: false,
    price: null,
    currency,
    message: "Debes especificar productId o productName para consultar el precio actual.",
  };
});
