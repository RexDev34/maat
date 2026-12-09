import { db } from "../shared/firestore";
import { isValidToken } from "../shared/client-qr";
import { notFoundError } from "../shared/errors";
import type { DocData } from "../plans/tenant";

export type TicketResult =
  | { available: false }
  | {
      available: true;
      kind: "staff";
      businessId: string;
      saleId: string;
    }
  | {
      available: true;
      kind: "customer";
      ticket: {
        businessName: string;
        branchName: string;
        folio: number;
        date: string | null;
        total: number;
        status: string;
        expiresAt: string | null;
        items: { name: string; quantity: number; price: number; total: number; isService: boolean }[];
        subtotal: number;
        discount: number;
        tax: number;
        paymentMethod: string;
      };
    };

const NOT_AVAILABLE = { available: false } as const;

function iso(v: unknown): string | null {
  const t = v as { toDate?: () => Date } | undefined;
  return t && typeof t.toDate === "function" ? t.toDate().toISOString() : null;
}

/**
 * Consulta de un ticket por su QR. Nadie lee el ticket directo de la base de datos:
 *  - personal del negocio de esa venta -> referencia para abrir la venta;
 *  - cliente con la venta ligada a su cuenta (y dentro de 30 dias) -> nota completa;
 *  - cualquier otro caso -> "no disponible", sin revelar si el ticket existe.
 */
export async function getTicket(p: {
  uid: string;
  token: unknown;
  isMember: (businessId: string) => Promise<boolean>;
  now?: number;
}): Promise<TicketResult> {
  if (!isValidToken(p.token)) return NOT_AVAILABLE;
  const idx = await db.doc(`ticketQrTokens/${p.token}`).get();
  if (!idx.exists) return NOT_AVAILABLE;
  const { businessId, saleId } = idx.data() as { businessId: string; saleId: string };

  if (await p.isMember(businessId)) return { available: true, kind: "staff", businessId, saleId };

  const snap = await db.doc(`users/${p.uid}/purchases/${businessId}_${saleId}`).get();
  if (!snap.exists) return NOT_AVAILABLE;
  const d = snap.data() as DocData;
  const note = d.note as DocData | undefined | null;
  const expires = d.noteExpiresAt as { toMillis?: () => number } | null | undefined;
  const now = p.now ?? Date.now();
  if (d.ticketToken !== p.token || !note || !expires?.toMillis || expires.toMillis() <= now) return NOT_AVAILABLE;

  return {
    available: true,
    kind: "customer",
    ticket: {
      businessName: String(d.businessName ?? ""),
      branchName: String(d.branchName ?? ""),
      folio: Number(d.folio ?? 0),
      date: iso(d.date),
      total: Number(d.total ?? 0),
      status: String(d.status ?? "COMPLETED"),
      expiresAt: iso(d.noteExpiresAt),
      items: (note.items as DocData[]) as never,
      subtotal: Number(note.subtotal ?? 0),
      discount: Number(note.discount ?? 0),
      tax: Number(note.tax ?? 0),
      paymentMethod: String(note.paymentMethod ?? ""),
    },
  };
}

/** Datos publicos de una sucursal a partir de su QR (para abrir su perfil en la app). */
export async function resolveBranch(p: {
  token: unknown;
}): Promise<{ businessId: string; name: string; slug: string | null }> {
  if (!isValidToken(p.token)) notFoundError("Código no válido");
  const idx = await db.doc(`branchQrTokens/${p.token}`).get();
  if (!idx.exists) notFoundError("Código no válido");
  const businessId = String((idx.data() as DocData).businessId);
  const [biz, profile] = await Promise.all([
    db.doc(`businesses/${businessId}`).get(),
    db.collection("publicProfiles").where("businessId", "==", businessId).limit(1).get(),
  ]);
  if (!biz.exists) notFoundError("Código no válido");
  const prof = profile.empty ? null : (profile.docs[0]!.data() as DocData);
  const name = String(prof?.name ?? (biz.data() as DocData).name ?? "");
  return { businessId, name, slug: prof && typeof prof.slug === "string" ? prof.slug : null };
}
