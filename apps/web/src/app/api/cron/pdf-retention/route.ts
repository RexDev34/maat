import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { shouldRetainPdf } from '@maat/core';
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
    let deletedCount = 0;
    let extendedCount = 0;

    const snap = await adminDb
      .collectionGroup('serviceOrders')
      .where('remissionPdfUrl', '!=', null)
      .limit(100)
      .get();

    const batch = adminDb.batch();
    let batchWrites = 0;

    for (const d of snap.docs) {
      examinedCount++;
      const order = d.data() as ServiceOrder;

      if (order.pdfDeletedAt) continue;

      const pdfDate = order.pdfGeneratedAt?.toDate
        ? order.pdfGeneratedAt.toDate()
        : order.createdAt?.toDate
        ? order.createdAt.toDate()
        : now;

      const retentionCheck = shouldRetainPdf({
        orderStatus: order.status,
        balanceDue: order.balanceDue || 0,
        pdfCreatedAt: pdfDate,
        now,
        retentionDays: 30,
      });

      if (retentionCheck.shouldDelete) {
        const history = order.history || [];
        history.push({
          id: `evt_${Date.now()}_pdf_cron_del`,
          type: 'PDF_RETENTION_CLEANUP' as any,
          description: 'Archivo PDF purgado del almacenamiento por política de retención de 30 días (regenerable)',
          byUserId: 'cron-job',
          byUserName: 'Tarea Programada de Retención',
          timestamp: new Date(),
        });

        batch.update(d.ref, {
          remissionPdfUrl: null,
          pdfDeletedAt: new Date(),
          history,
        });
        batchWrites++;
        deletedCount++;
      } else if (
        retentionCheck.extendReason &&
        (order as Record<string, any>).pdfRetentionExtendReason !== retentionCheck.extendReason
      ) {
        batch.update(d.ref, {
          pdfRetentionExtendedAt: new Date(),
          pdfRetentionExtendReason: retentionCheck.extendReason,
        });
        batchWrites++;
        extendedCount++;
      }
    }

    if (batchWrites > 0) {
      await batch.commit();
    }

    return NextResponse.json({
      success: true,
      examined: examinedCount,
      deleted: deletedCount,
      extended: extendedCount,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    console.error('Error running PDF retention cron:', error);
    return NextResponse.json({ error: 'Error interno ejecutando tarea de retención.' }, { status: 500 });
  }
}
