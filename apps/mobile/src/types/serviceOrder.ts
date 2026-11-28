export type ServiceOrderStatus =
  | 'RECIBIDO'
  | 'EN_PROCESO'
  | 'LISTO'
  | 'ENTREGADO'
  | 'CANCELADO'
  | 'ABANDONADO';

export interface PublicOrderTracking {
  folio?: string;
  businessName?: string;
  status: ServiceOrderStatus;
  itemType?: string;
  brand: string;
  model: string;
  customerName: string;
  totalQuoted?: number;
  amountPaid?: number;
  balanceDue: number;
  warrantyDays?: number;
  problemDescription?: string;
  accessories?: string;
  readyAt?: any;
  daysWaitingPickup?: number;
  termsAccepted?: boolean;
  termsVersion?: string;
  customerSignature?: string;
  signedAt?: any;
  signedByUserName?: string;
  statusHistory: {
    status: ServiceOrderStatus;
    timestamp: any;
    label: string;
  }[];
}

export interface CustomerRemissionNoteView {
  id: string;
  folio: string;
  businessName: string;
  customerName: string;
  customerPhone?: string;
  itemType: string;
  brand: string;
  model: string;
  color: string;
  problemDescription: string;
  accessories: string;
  condition: string;
  serviceName?: string;
  totalQuoted: number;
  amountPaid: number;
  balanceDue: number;
  status: ServiceOrderStatus;
  warrantyDays: number;
  readyAt?: any;
  daysWaitingPickup?: number;
  termsAccepted: boolean;
  termsAcceptedAt?: any;
  termsVersion?: string;
  customerSignature?: string;
  signedAt?: any;
  signedByUserName?: string;
  remissionPdfUrl?: string;
  statusHistory: {
    status: ServiceOrderStatus;
    timestamp: any;
    label: string;
  }[];
}
