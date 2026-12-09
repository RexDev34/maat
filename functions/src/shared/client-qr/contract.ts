// GENERADO desde packages/client-qr/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
/**
 * Contrato de las funciones de QR de clientes (docs/clientes-qr-contrato.md).
 * Cada plataforma pasa su propio invocador (`httpsCallable` en web, `FirebaseFunctions` en Flutter).
 */

export const CLIENT_QR_FUNCTIONS = {
  ensureMyClientQr: 'clientQr-ensureMyClientQr',
  previewClientByQr: 'clientQr-previewClientByQr',
  addClientByQr: 'clientQr-addClientByQr',
  unlinkBusiness: 'clientQr-unlinkBusiness',
  getTicket: 'clientQr-getTicket',
  resolveBranchQr: 'clientQr-resolveBranchQr',
} as const;

/** Mensaje generico para cualquier codigo inexistente o mal formado. */
export const INVALID_CODE_MESSAGE = 'Código no válido';

/** `details.code` de los errores de las funciones. */
export const CLIENT_QR_ERROR = {
  PLAN_LIMIT_REACHED: 'PLAN_LIMIT_REACHED',
  QR_LOCKED: 'QR_LOCKED',
  FEATURE_DISABLED: 'FEATURE_DISABLED',
  BRANCH_OVER_LIMIT: 'BRANCH_OVER_LIMIT',
} as const;
export type ClientQrErrorCode = (typeof CLIENT_QR_ERROR)[keyof typeof CLIENT_QR_ERROR];

export interface EnsureMyClientQrResponse {
  token: string;
  shortCode: string;
}

/** Se envia `token` o `shortCode`. `businessId` es la sucursal actual. */
export interface ClientByQrRequest {
  businessId: string;
  token?: string;
  shortCode?: string;
}

export interface PreviewClientByQrResponse {
  displayName: string;
  photoURL: string | null;
  /** `*** *** 1234`; vacio si el cliente no comparte su telefono. */
  phoneMasked: string;
  alreadyClient: boolean;
  customerId: string | null;
}

export interface AddClientByQrResponse {
  customerId: string;
  customerName: string;
  status: 'created' | 'linked' | 'existing';
}

export interface UnlinkBusinessRequest {
  /** Id del negocio principal (tenant) tal como aparece en `users/{uid}/businessLinks`. */
  tenantId: string;
}
export interface UnlinkBusinessResponse {
  unlinkedCustomers: number;
}

export interface GetTicketRequest {
  token: string;
}
export interface TicketItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
  isService: boolean;
}
export type GetTicketResponse =
  | { available: false }
  | { available: true; kind: 'staff'; businessId: string; saleId: string }
  | {
      available: true;
      kind: 'customer';
      ticket: {
        businessName: string;
        branchName: string;
        folio: number;
        date: string | null;
        total: number;
        status: 'COMPLETED' | 'CANCELLED' | 'REFUNDED';
        expiresAt: string | null;
        items: TicketItem[];
        subtotal: number;
        discount: number;
        tax: number;
        paymentMethod: string;
      };
    };

export interface ResolveBranchQrRequest {
  token: string;
}
export interface ResolveBranchQrResponse {
  businessId: string;
  name: string;
  slug: string | null;
}

/** Invocador de funciones de cada plataforma: recibe el nombre y los datos, devuelve `data` del resultado. */
export type CallFunction = <Req, Res>(name: string, data: Req) => Promise<Res>;

export function createClientQrApi(call: CallFunction) {
  return {
    ensureMyClientQr: () => call<Record<string, never>, EnsureMyClientQrResponse>(CLIENT_QR_FUNCTIONS.ensureMyClientQr, {}),
    previewClientByQr: (req: ClientByQrRequest) =>
      call<ClientByQrRequest, PreviewClientByQrResponse>(CLIENT_QR_FUNCTIONS.previewClientByQr, req),
    addClientByQr: (req: ClientByQrRequest) =>
      call<ClientByQrRequest, AddClientByQrResponse>(CLIENT_QR_FUNCTIONS.addClientByQr, req),
    unlinkBusiness: (req: UnlinkBusinessRequest) =>
      call<UnlinkBusinessRequest, UnlinkBusinessResponse>(CLIENT_QR_FUNCTIONS.unlinkBusiness, req),
    getTicket: (req: GetTicketRequest) => call<GetTicketRequest, GetTicketResponse>(CLIENT_QR_FUNCTIONS.getTicket, req),
    resolveBranchQr: (req: ResolveBranchQrRequest) =>
      call<ResolveBranchQrRequest, ResolveBranchQrResponse>(CLIENT_QR_FUNCTIONS.resolveBranchQr, req),
  };
}

/** Clasifica el error de una llamada para decidir que mostrar. `code` es el codigo de Firebase Functions sin prefijo. */
export type QrFailure = 'invalid' | 'limit' | 'locked' | 'disabled' | 'overLimitBranch' | 'offline' | 'other';
export function classifyQrError(err: unknown): QrFailure {
  const e = err as { code?: string; details?: { code?: string } } | null;
  const code = String(e?.code ?? '').replace(/^functions\//, '');
  const detail = e?.details?.code;
  if (code === 'not-found') return 'invalid';
  if (detail === CLIENT_QR_ERROR.PLAN_LIMIT_REACHED) return 'limit';
  if (detail === CLIENT_QR_ERROR.QR_LOCKED) return 'locked';
  if (detail === CLIENT_QR_ERROR.FEATURE_DISABLED) return 'disabled';
  if (detail === CLIENT_QR_ERROR.BRANCH_OVER_LIMIT) return 'overLimitBranch';
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'internal' && !detail) return 'offline';
  return 'other';
}
