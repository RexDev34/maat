import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  sanitizePublicProduct,
  verifyToolContext,
} from "./catalogHelpers";

export const checkStock = onCall(CALLABLE_OPTIONS, async (request) => {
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
    "checkStock"
  );

  if (productId) {
    const docSnap = await paths.products(businessId).doc(productId).get();
    if (!docSnap.exists) {
      return {
        found: false,
        inStock: false,
        availableQuantity: 0,
        message: "El producto solicitado no existe en el inventario del negocio.",
      };
    }

    const summary = sanitizePublicProduct(docSnap.data() || {}, docSnap.id, currency);
    return {
      found: true,
      productId: summary.productId,
      name: summary.name,
      sku: summary.sku,
      inStock: summary.inStock,
      availableQuantity: summary.availableQuantity,
      verifiedAt: new Date().toISOString(),
    };
  }

  if (queryText) {
    const snap = await paths.products(businessId).limit(150).get();
    const lower = queryText.toLowerCase();
    const matches = snap.docs
      .filter((d) => {
        const p = d.data();
        return (
          p.isActive !== false &&
          (String(p.name || "").toLowerCase().includes(lower) ||
            String(p.sku || "").toLowerCase().includes(lower))
        );
      })
      .slice(0, 5)
      .map((d) => {
        const s = sanitizePublicProduct(d.data(), d.id, currency);
        return {
          productId: s.productId,
          name: s.name,
          sku: s.sku,
          inStock: s.inStock,
          availableQuantity: s.availableQuantity,
        };
      });

    return {
      found: matches.length > 0,
      items: matches,
      verifiedAt: new Date().toISOString(),
    };
  }

  return {
    found: false,
    inStock: false,
    availableQuantity: 0,
    message: "Se requiere productId o productName para verificar existencias.",
  };
});
