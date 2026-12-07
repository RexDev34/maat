import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { evaluateLimit, limitReachedMessage } from '@maat/plans';
import { ApiError, handleApi, readJson, requireSafeId, requireUser } from '@/lib/server/http';
import { assertTenantOwner, db, limitsOf, planIdOf } from '@/lib/server/tenant';

export const runtime = 'nodejs';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Alta de sucursal (servidor). Valida el limite `branches` del plan; el trigger
 * plansOnBusinessCreated cuenta la sucursal y marca overLimit si dos altas compiten.
 */
export const POST = handleApi(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req);
  const parentId = requireSafeId(body.businessId);
  const { tenantId, tenant } = await assertTenantOwner(user, parentId);
  if (tenant.ownerId !== user.uid) throw new ApiError(403, 'Solo el dueño puede abrir establecimientos.');

  const name = str(body.name, 120);
  if (!name) throw new ApiError(400, 'El nombre del establecimiento es obligatorio.');

  // Cuenta real de establecimientos del tenant (principal + sucursales), sin depender del contador.
  const limits = limitsOf(tenant);
  const existing = await db().collection('businesses').where('tenantId', '==', tenantId).count().get();
  const branchCount = Math.max(1, existing.data().count);
  if (!evaluateLimit(limits.branches, branchCount).allowed) {
    throw new ApiError(403, limitReachedMessage('branches', planIdOf(tenant), limits.branches), {
      code: 'PLAN_LIMIT_REACHED',
      limitKey: 'branches',
      limit: limits.branches,
    });
  }

  const ref = db().collection('businesses').doc();
  const slugBase = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const now = new Date();
  const batch = db().batch();
  batch.set(ref, {
    name,
    slug: `${slugBase || 'sucursal'}-${ref.id.slice(0, 5).toLowerCase()}`,
    industry: str(body.nicheId, 64) || tenant.industry || null,
    nicheId: str(body.nicheId, 64) || tenant.nicheId || null,
    businessTypeName: str(body.businessTypeName, 120) || tenant.businessTypeName || null,
    country: str(body.country, 8) || tenant.country || 'MX',
    city: str(body.city, 120),
    address: str(body.address, 300),
    phone: str(body.phone, 40),
    currency: str(body.currency, 8) || tenant.currency || 'MXN',
    timeZone: str(body.timeZone, 64) || tenant.timeZone || 'America/Mexico_City',
    taxRate: Number.isFinite(Number(body.taxRate)) ? Number(body.taxRate) : tenant.taxRate ?? 0,
    isPublic: true,
    ownerId: user.uid,
    tenantId,
    isMainBranch: false,
    planId: planIdOf(tenant),
    plan: planIdOf(tenant).toUpperCase(),
    subscriptionStatus: tenant.subscriptionStatus ?? 'free',
    effectiveLimits: limits,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(db().collection('businessMembers').doc(`${ref.id}_${user.uid}`), {
    businessId: ref.id,
    userId: user.uid,
    email: user.email || '',
    role: 'OWNER',
    status: 'active',
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(
    db().collection('users').doc(user.uid),
    { memberships: FieldValue.arrayUnion({ businessId: ref.id, businessName: name, role: 'OWNER' }), currentBusinessId: ref.id, updatedAt: now },
    { merge: true }
  );
  await batch.commit();
  return NextResponse.json({ ok: true, businessId: ref.id });
});
