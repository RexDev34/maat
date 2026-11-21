import { onCall } from "firebase-functions/v2/https";
import { PublicProductSummary } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  sanitizePublicProduct,
  verifyToolContext,
} from "./catalogHelpers";

export const searchProducts = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    "searchProducts"
  );

  const queryText = typeof data.query === "string" ? data.query.trim().toLowerCase() : "";
  const categoryFilter =
    typeof data.category === "string" ? data.category.trim().toLowerCase() : "";
  const onlyInStock = Boolean(data.onlyInStock);
  const maxResults = Math.min(Math.max(1, Number(data.maxResults) || 10), 20);

  const snap = await paths.products(businessId).limit(200).get();
  const queryTokens = queryText.split(/\s+/).filter(Boolean);

  const scored: Array<{ product: PublicProductSummary; score: number }> = [];

  for (const docSnap of snap.docs) {
    const raw = docSnap.data();
    if (raw.isActive === false) continue;

    const item = sanitizePublicProduct(raw, docSnap.id, currency);
    if (onlyInStock && !item.inStock) continue;
    if (categoryFilter && !item.category.toLowerCase().includes(categoryFilter)) continue;

    if (queryTokens.length === 0) {
      scored.push({ product: item, score: 1 });
      continue;
    }

    const attrText = Object.entries(item.attributes)
      .map(([k, v]) => `${k} ${v}`)
      .join(" ")
      .toLowerCase();
    const searchable = `${item.name} ${item.sku} ${item.category} ${
      item.description || ""
    } ${attrText}`.toLowerCase();

    let score = 0;
    let matched = 0;
    for (const token of queryTokens) {
      if (item.name.toLowerCase().includes(token)) {
        score += 4;
        matched++;
      } else if (item.sku.toLowerCase().includes(token)) {
        score += 5;
        matched++;
      } else if (attrText.includes(token)) {
        score += 3;
        matched++;
      } else if (searchable.includes(token)) {
        score += 1;
        matched++;
      }
    }

    if (matched > 0) {
      if (matched === queryTokens.length) score += 5;
      scored.push({ product: item, score });
    }
  }

  const results = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((s) => s.product);

  return {
    businessId,
    query: queryText,
    totalFound: results.length,
    products: results,
  };
});
