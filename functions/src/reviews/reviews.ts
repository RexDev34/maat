import { onCall } from "firebase-functions/v2/https";
import * as crypto from "crypto";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import {
  failedPreconditionError,
  invalidArgumentError,
  notFoundError,
} from "../shared/errors";
import { verifyAuthenticated, verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export interface SubmitReviewRequest {
  businessId: string;
  orderId?: string;
  authorName: string;
  rating: number; // 1 to 5
  tags?: string[];
  comment: string;
  serviceOrProductAcquired?: string;
}

export const reviewsSubmitReview = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as SubmitReviewRequest;
    const businessId = data.businessId ? String(data.businessId).trim() : "";
    const orderId = data.orderId ? String(data.orderId).trim() : "";
    const authorName = data.authorName
      ? String(data.authorName).trim().slice(0, 120)
      : actor.name || "Cliente";
    const comment = data.comment ? String(data.comment).trim() : "";
    const rating = Number(data.rating);

    if (!SAFE_ID_RE.test(businessId)) {
      invalidArgumentError("Se requiere businessId válido.");
    }
    if (orderId && !SAFE_ID_RE.test(orderId)) {
      invalidArgumentError("orderId inválido.");
    }
    if (!Number.isFinite(rating) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      invalidArgumentError("La calificación debe ser un número entero entre 1 y 5 estrellas.");
    }
    if (!comment || comment.length < 2) {
      invalidArgumentError("El comentario de la reseña no puede estar vacío.");
    }

    await enforceRateLimit({
      businessId,
      actorUid: actor.uid,
      bucket: "review_submit",
      maxRequests: 5,
      windowMs: 3_600_000,
    });

    const bizRef = db.collection("businesses").doc(businessId);
    const bizSnap = await bizRef.get();
    if (!bizSnap.exists) {
      notFoundError("El negocio especificado no existe.");
    }

    const bizData = bizSnap.data() || {};

    // Strictly verify order ownership before granting isVerifiedCustomer badge
    let isVerifiedCustomer = false;
    if (orderId) {
      const ordSnap = await db
        .collection("businesses")
        .doc(businessId)
        .collection("serviceOrders")
        .doc(orderId)
        .get()
        .catch(() => null);
      if (ordSnap?.exists) {
        const ordData = ordSnap.data() || {};
        isVerifiedCustomer =
          ordData.linkedUserId === actor.uid || ordData.customerId === actor.uid;
      }
    }

    // Deterministic per-order or server-generated ID — NEVER accept arbitrary client review IDs
    const reviewId = orderId
      ? `rev_ord_${orderId}_${actor.uid.slice(0, 12)}`
      : `rev_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
    const reviewRef = bizRef.collection("reviews").doc(reviewId);

    const nowMs = Date.now();
    const safeTags = Array.isArray(data.tags)
      ? data.tags
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 40))
          .slice(0, 8)
      : [];

    const reviewData = {
      id: reviewId,
      businessId,
      orderId: orderId || null,
      authorUid: actor.uid,
      authorName,
      rating,
      tags: safeTags,
      comment: comment.slice(0, 1200),
      isVerifiedCustomer,
      serviceOrProductAcquired: data.serviceOrProductAcquired
        ? String(data.serviceOrProductAcquired).trim().slice(0, 200)
        : null,
      ownerReply: null,
      ownerReplyAt: null,
      createdAt: nowMs,
      serverCreatedAt: FieldValue.serverTimestamp(),
    };

    // Atomically create review (refusing overwrites) and update incremental aggregates.
    // The onBusinessWritten trigger propagates updated ratingAverage/ratingCount/reviewCount to public projections.
    await db.runTransaction(async (tx) => {
      const [existingReviewSnap, freshBizSnap] = await Promise.all([
        tx.get(reviewRef),
        tx.get(bizRef),
      ]);

      if (existingReviewSnap.exists) {
        failedPreconditionError("Ya existe una reseña registrada para esta orden.");
      }

      const freshBiz = freshBizSnap.data() || bizData;
      const prevCount =
        typeof freshBiz.ratingCount === "number" && freshBiz.ratingCount >= 0
          ? freshBiz.ratingCount
          : typeof freshBiz.reviewCount === "number" && freshBiz.reviewCount >= 0
          ? freshBiz.reviewCount
          : 0;
      const prevSum =
        typeof freshBiz.ratingSum === "number" && freshBiz.ratingSum >= 0
          ? freshBiz.ratingSum
          : typeof freshBiz.ratingAverage === "number" && prevCount > 0
          ? freshBiz.ratingAverage * prevCount
          : 0;

      const nextCount = prevCount + 1;
      const nextSum = prevSum + rating;
      const nextAverage = Math.round((nextSum / nextCount) * 10) / 10;

      tx.create(reviewRef, reviewData);
      tx.set(
        bizRef,
        {
          ratingSum: nextSum,
          ratingAverage: nextAverage,
          ratingCount: nextCount,
          reviewCount: nextCount,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    return {
      success: true,
      reviewId,
      isVerifiedCustomer,
    };
  }
);

export const reviewsGetBusinessReviews = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as { businessId?: string };
    const businessId = data.businessId ? String(data.businessId).trim() : "";

    if (!SAFE_ID_RE.test(businessId)) {
      invalidArgumentError("Se requiere businessId válido.");
    }

    const reviewsSnap = await db
      .collection("businesses")
      .doc(businessId)
      .collection("reviews")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const reviews = reviewsSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        businessId,
        orderId: d.orderId || null,
        authorName: d.authorName || "Cliente",
        rating: d.rating || 5,
        tags: d.tags || [],
        comment: d.comment || "",
        isVerifiedCustomer: Boolean(d.isVerifiedCustomer),
        serviceOrProductAcquired: d.serviceOrProductAcquired || null,
        ownerReply: d.ownerReply || null,
        ownerReplyAt: d.ownerReplyAt || null,
        createdAt: d.createdAt?.toMillis
          ? d.createdAt.toMillis()
          : typeof d.createdAt === "number"
          ? d.createdAt
          : Date.now(),
      };
    });

    return {
      reviews,
      total: reviews.length,
    };
  }
);

/**
 * Allows an authenticated business Admin/Owner/Staff to post a public reply to a customer review.
 */
export const reviewsReplyToReview = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      businessId?: string;
      reviewId?: string;
      reply?: string;
    };

    const businessId = (data.businessId || "").trim();
    const reviewId = (data.reviewId || "").trim();
    const reply = (data.reply || "").trim();

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(reviewId) || !reply) {
      invalidArgumentError("Se requieren businessId, reviewId y reply válidos.");
    }

    const member = await verifyBusinessMember(request, businessId);

    const reviewRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("reviews")
      .doc(reviewId);
    const reviewSnap = await reviewRef.get();

    if (!reviewSnap.exists) {
      notFoundError("Reseña no encontrada.");
    }

    const nowMs = Date.now();
    await reviewRef.update({
      ownerReply: reply.slice(0, 1000),
      ownerReplyAt: nowMs,
      ownerReplyBy: member.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      reviewId,
      ownerReply: reply.slice(0, 1000),
      ownerReplyAt: nowMs,
    };
  }
);
