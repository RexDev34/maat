import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import { collectionGroup, getDocs, doc, updateDoc, serverTimestamp, query, where, limit } from 'firebase/firestore';
import { shouldRetainPdf } from '@maat/core';
import { ServiceOrder } from '@maat/types';

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    // Fail-closed security: In production or when configured, require exact secret
    if (process.env.NODE_ENV === 'production' || cronSecret) {
      if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'No autorizado: Se requiere secret de cron válido.' }, { status: 401 });
      }
    }

    const now = new Date();
    let examinedCount = 0;
    let deletedCount = 0;
    let extendedCount = 0;

    let docs: any[] = [];
    let adminDbSuccessful = false;

    if (adminDb) {
      try {
        const snap = await adminDb
          .collectionGroup('serviceOrders')
          .where('remissionPdfUrl', '!=', null)
          .limit(100)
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
          where('remissionPdfUrl', '!=', null),
          limit(100)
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

      // Si ya está marcado como eliminado, saltar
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

        if (d.ref.update) {
          await d.ref.update({
            remissionPdfUrl: null,
            pdfDeletedAt: new Date(),
            history,
          });
        }
        deletedCount++;
      } else if (retentionCheck.extendReason) {
        if (d.ref.update) {
          await d.ref.update({
            pdfRetentionExtendedAt: new Date(),
            pdfRetentionExtendReason: retentionCheck.extendReason,
          });
        }
        extendedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      examined: examinedCount,
      deleted: deletedCount,
      extended: extendedCount,
      timestamp: now.toISOString(),
    });
  } catch (error: any) {
    console.error('Error running PDF retention cron:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
