import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { calculatePickupWaitingPeriod } from '@maat/core';
import { ServiceOrder } from '@maat/types';

function isAuthorizedCronRequest(authHeader: string | null, cronSecret: string | undefined): boolean {
  if (!cronSecret || !authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length);
  const expectedHash = crypto.createHash('sha256').update(cronSecret).digest();
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(expectedHash, providedHash);
}

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    // Unconditional fail-closed authorization with timing-safe comparison
    if (!isAuthorizedCronRequest(authHeader, cronSecret)) {
      return NextResponse.json(
        { error: 'No autorizado: Se requiere secret de cron válido.' },
        { status: 401 }
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: 'Servicio de base de datos no disponible.' },
        { status: 503 }
      );
    }

    const now = new Date();
    let examinedCount = 0;
    let expiredDeclaredCount = 0;
    let urgentCount = 0;

    const snap = await adminDb
      .collectionGroup('serviceOrders')
      .where('status', '==', 'LISTO')
      .limit(200)
      .get();

    const batch = adminDb.batch();

    for (const d of snap.docs) {
      examinedCount++;
      const order = d.data() as ServiceOrder;

      const readyDate = order.readyAt?.toDate
        ? order.readyAt.toDate()
        : order.updatedAt?.toDate
        ? order.updatedAt.toDate()
        : now;

      const waitingInfo = calculatePickupWaitingPeriod(readyDate, now, 30);

      if (waitingInfo.isExpired) {
        const history = order.history || [];
        const reason = `Vencimiento del plazo de 30 días naturales sin retiro (${waitingInfo.daysWaiting} días transcurridos). Declaratoria automática de abandono para venta y recuperación de refacciones y costos.`;

        history.push({
          id: `evt_${Date.now()}_cron_abandon`,
          type: 'ABANDONED_DECLARED',
          description: reason,
          byUserId: 'cron-job',
          byUserName: 'Proceso Automático de Abandono (MAAT)',
          timestamp: new Date(),
          metadata: {
            daysWaiting: waitingInfo.daysWaiting,
            previousStatus: 'LISTO',
            nextStatus: 'ABANDONADO',
          },
        });

        batch.update(d.ref, {
          status: 'ABANDONADO',
          abandonedAt: new Date(),
          abandonReason: reason,
          history,
          updatedAt: new Date(),
        });
        expiredDeclaredCount++;
      } else if (waitingInfo.urgencyLevel === 'URGENT') {
        urgentCount++;
      }
    }

    if (expiredDeclaredCount > 0) {
      await batch.commit();
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      examinedCount,
      expiredDeclaredCount,
      urgentCount,
      message: `Revisión de 30 días completada. ${expiredDeclaredCount} órdenes pasaron a ABANDONADO PARA VENTA.`,
    });
  } catch (error) {
    console.error('Error in service orders abandonment cron:', error);
    return NextResponse.json(
      { error: 'Error interno del servidor en tarea de abandono.' },
      { status: 500 }
    );
  }
}
