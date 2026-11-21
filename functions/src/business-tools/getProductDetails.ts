import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  sanitizePublicProduct,
  verifyToolContext,
} from "./catalogHelpers";

export const getProductDetails = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const productId = typeof data.productId === "string" ? data.productId.trim() : "";
  const sku = typeof data.sku === "string" ? data.sku.trim() : "";
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    "getProductDetails"
  );

  if (productId) {
    const docSnap = await paths.products(businessId).doc(productId).get();
    if (!docSnap.exists || docSnap.data()?.isActive === false) {
      return {
        found: false,
        product: null,
        message: "Producto no encontrado en el catalogo de este negocio.",
      };
    }
    return {
      found: true,
      product: sanitizePublicProduct(docSnap.data() || {}, docSnap.id, currency),
    };
  }

  if (sku) {
    const qSnap = await paths.products(businessId).where("sku", "==", sku).limit(1).get();
    if (qSnap.empty || qSnap.docs[0].data().isActive === false) {
      return {
        found: false,
        product: null,
        message: `No se encontro producto con SKU ${sku}.`,
      };
    }
    return {
      found: true,
      product: sanitizePublicProduct(qSnap.docs[0].data(), qSnap.docs[0].id, currency),
    };
  }

  return {
    found: false,
    product: null,
    message: "Debes proporcionar productId o sku para consultar detalles.",
  };
});
