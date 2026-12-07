export type * from "./ai-chat-types";

export type ServiceOrderStatus =
  | "RECIBIDO"
  | "EN_PROCESO"
  | "LISTO"
  | "ENTREGADO"
  | "CANCELADO";

export interface ServiceOrder {
  id?: string;
  businessId: string;
  orderNumber: string;
  status: ServiceOrderStatus;
  balanceDue?: number;
  total?: number;
  remissionPdfUrl?: string | null;
  pdfGeneratedAt?: any;
  pdfDeletedAt?: any;
  history?: any[];
  createdAt?: any;
  updatedAt?: any;
  [key: string]: any;
}

export interface AuthenticatedActor {
  uid: string;
  email?: string;
  name?: string;
  appCheckVerified: boolean;
}

export interface VerifiedBusinessMember extends AuthenticatedActor {
  businessId: string;
  role: "OWNER" | "ADMIN" | "MANAGER" | "CASHIER";
  status: "active";
  permissions: string[];
  businessData?: Record<string, any>;
}
