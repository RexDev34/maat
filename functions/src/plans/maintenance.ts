import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions/v2";
import { db, Timestamp } from "../shared/firestore";
import {
  BILLING_TIME_ZONE,
  getEffectiveLimits,
  trialDaysRemaining,
  trialNoticeDue,
  type TrialNotice,
} from "../shared/plans";
import { reconcileOverLimit } from "./overLimit";
import { mirrorPlanToBranches } from "./propagation";
import { currentUsage } from "./usage";
import { toDate, type DocData } from "./tenant";

export async function notifyOwner(
  businessId: string,
  ownerId: string | undefined,
  notice: { title: string; message: string; eventType: string; link?: string }
): Promise<void> {
  const now = Date.now();
  const payload = {
    businessId,
    type: "SYSTEM",
    eventType: notice.eventType,
    title: notice.title,
    message: notice.message,
    link: notice.link ?? "/admin/plan",
    isRead: false,
    createdAt: now,
    updatedAt: now,
  };
  const writes: Promise<unknown>[] = [db.collection("businesses").doc(businessId).collection("notifications").add(payload)];
  if (ownerId) writes.push(db.collection("users").doc(ownerId).collection("notifications").add(payload));
  await Promise.all(writes);
}

const TRIAL_NOTICE_TEXT: Record<TrialNotice, (days: number) => { title: string; message: string }> = {
  day10: (days) => ({
    title: `Te quedan ${days} días de Pro`,
    message: "Elige tu plan para no perder funciones de Pro. Conservas todos tus datos.",
  }),
  day13: () => ({
    title: "Mañana termina tu prueba de Pro",
    message: "Si no eliges un plan pasarás a Free. Nada se borra: lo que exceda queda en solo lectura.",
  }),
};

/** Paso 1: avisos y vencimiento de pruebas locales de Pro. */
export async function processTrials(now: Date): Promise<number> {
  const snap = await db.collection("businesses").where("subscriptionStatus", "==", "trialing").get();
  let expired = 0;
  for (const doc of snap.docs) {
    const data = doc.data() as DocData;
    if (data.tenantId && data.tenantId !== doc.id) continue; // solo el principal
    if (data.stripeSubscriptionId) continue; // prueba gestionada por Stripe (pago durante la prueba)
    const endsAt = toDate(data.trialEndsAt);
    if (!endsAt) continue;

    if (endsAt.getTime() <= now.getTime()) {
      await doc.ref.set(
        {
          planId: "free",
          plan: "FREE",
          subscriptionStatus: "free",
          effectiveLimits: getEffectiveLimits("free"),
          trialEndedAt: Timestamp.fromDate(now),
        },
        { merge: true }
      );
      await notifyOwner(doc.id, data.ownerId as string | undefined, {
        eventType: "TRIAL_ENDED",
        title: "Terminó tu prueba de Pro",
        message: "Ahora estás en Free. Tus datos siguen ahí; lo que exceda el plan quedó en solo lectura.",
      });
      expired++;
      continue;
    }

    const notice = trialNoticeDue(endsAt, now);
    const sent = Array.isArray(data.trialNoticesSent) ? (data.trialNoticesSent as string[]) : [];
    if (notice && !sent.includes(notice)) {
      const text = TRIAL_NOTICE_TEXT[notice](trialDaysRemaining(endsAt, now));
      await notifyOwner(doc.id, data.ownerId as string | undefined, { eventType: `TRIAL_${notice.toUpperCase()}`, ...text });
      await doc.ref.set({ trialNoticesSent: [...sent, notice] }, { merge: true });
    }
  }
  return expired;
}

/** Paso 2: fin de la gracia de 7 dias por falta de pago -> Free con solo lectura. */
export async function processGracePeriods(now: Date): Promise<number> {
  const snap = await db.collection("businesses").where("subscriptionStatus", "==", "past_due").get();
  let downgraded = 0;
  for (const doc of snap.docs) {
    const data = doc.data() as DocData;
    if (data.tenantId && data.tenantId !== doc.id) continue;
    const graceEndsAt = toDate(data.graceEndsAt);
    if (!graceEndsAt || graceEndsAt.getTime() > now.getTime() || data.planId === "free") continue;
    await doc.ref.set(
      { planId: "free", plan: "FREE", effectiveLimits: getEffectiveLimits("free") },
      { merge: true }
    );
    await notifyOwner(doc.id, data.ownerId as string | undefined, {
      eventType: "GRACE_ENDED",
      title: "Tu plan pasó a Free por falta de pago",
      message: "Actualiza tu método de pago para recuperar tu plan. No se borró ningún dato.",
    });
    downgraded++;
  }
  return downgraded;
}

/** Paso 3: reinicio de contadores mensuales vencidos (los triggers tambien lo hacen al vuelo). */
export async function rollUsagePeriods(now: Date): Promise<number> {
  const snap = await db.collectionGroup("usage").where("periodEnd", "<=", Timestamp.fromDate(now)).get();
  let rolled = 0;
  for (const doc of snap.docs) {
    const tenantRef = doc.ref.parent.parent;
    if (!tenantRef) continue;
    const tenant = ((await tenantRef.get()).data() ?? {}) as DocData;
    const { patch } = currentUsage(doc.data() as DocData, tenant, now);
    if (Object.keys(patch).length) {
      await doc.ref.set({ ...patch, updatedAt: Timestamp.fromDate(now) }, { merge: true });
      rolled++;
    }
  }
  return rolled;
}

/** Paso 4: tenants marcados para reconciliar `overLimit` (p. ej. migracion o cambio manual). */
export async function processPendingReconciles(): Promise<number> {
  const snap = await db.collection("businesses").where("needsOverLimitReconcile", "==", true).limit(50).get();
  for (const doc of snap.docs) {
    await mirrorPlanToBranches(doc.id, doc.data() as DocData);
    await reconcileOverLimit(doc.id);
    await doc.ref.set({ needsOverLimitReconcile: false }, { merge: true });
  }
  return snap.size;
}

export async function runDailyPlanMaintenance(now = new Date()) {
  const result = {
    trialsExpired: await processTrials(now),
    graceEnded: await processGracePeriods(now),
    usageRolled: await rollUsagePeriods(now),
    reconciled: await processPendingReconciles(),
  };
  logger.info("plans.dailyMaintenance", result);
  return result;
}

export const plansDailyMaintenance = onSchedule(
  {
    schedule: "every day 03:00",
    timeZone: BILLING_TIME_ZONE,
    region: "us-central1",
    memory: "512MiB",
    maxInstances: 1,
    timeoutSeconds: 540,
    retryCount: 2,
  },
  async () => {
    await runDailyPlanMaintenance();
  }
);
