import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import { collectionGroup, getDocs, query, where, limit } from 'firebase/firestore';
import { calculatePickupWaitingPeriod, canDeclareAbandoned } from '@maat/core';
import { ServiceOrder } from '@maat/types';

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    // Fail-closed security
    if (process.env.NODE_ENV === 'production' || cronSecret) {
      if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json(
          { error: 'No autorizado: Se requiere secret de cron válido.' },
          { status: 401 }
        );
      }
    }

    const now = new Date();
    let examinedCount = 0;
    let expiredDeclaredCount = 0;
    let urgentCount = 0;

    let docs: any[] = [];
    let adminDbSuccessful = false;

    if (adminDb) {
      try {
        const snap = await adminDb
          .collectionGroup('serviceOrders')
          .where('status', '==', 'LISTO')
          .limit(200)
          .get();
        docs = snap.docs;
        adminDbSuccessful = true;
      } catch (err) {
        console.warn('Admin SDK collectionGroup error, using fallback:', err);
      }
    }

    if (!adminDbSuccessful) {
      try {
        const filteredQuery = query(
          collectionGroup(db, 'serviceOrders'),
          where('status', '==', 'LISTO'),
          limit(200)
        );
        const snap = await getDocs(filteredQuery);
        docs = snap.docs;
      } catch (clientErr) {
        console.error('Client SDK collectionGroup error:', clientErr);
      }
    }

    for (const d of docs) {
      examinedCount++;
      const order = d.data() as ServiceOrder;

      const readyDate = order.readyAt?.toDate
        ? order.readyAt.toDate()
        : order.updatedAt?.toDate
        ? order.updatedAt.toDate()
        : now;

      const waitingInfo = calculatePickupWaitingPeriod(readyDate, now, 30);

      if (waitingInfo.isExpired) {
        // Auto-declare abandonment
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

        if (d.ref.update) {
          await d.ref.update({
            status: 'ABANDONADO',
            abandonedAt: new Date(),
            abandonReason: reason,
            history,
            updatedAt: new Date(),
          });
        }
        expiredDeclaredCount++;
      } else if (waitingInfo.urgencyLevel === 'URGENT') {
        urgentCount++;
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      examinedCount,
      expiredDeclaredCount,
      urgentCount,
      message: `Revisión de 30 días completada. ${expiredDeclaredCount} órdenes pasaron a ABANDONADO PARA VENTA.`,
    });
  } catch (error: any) {
    console.error('Error in service orders abandonment cron:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno del servidor en tarea de abandono.' },
      { status: 500 }
    );
  }
}
