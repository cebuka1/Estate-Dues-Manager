export type PaymentCategory = 'Security Dues' | 'Development Fee' | 'Road Levy';
export type PaymentMethod = 'Bank Transfer' | 'Cash' | 'POS';
export type PaymentStatus = 'Paid' | 'Partially Paid' | 'Outstanding';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type OccupancyType = 'Landlord' | 'Tenant';
export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE';

export type NavSection =
  | 'dashboard'
  | 'residents'
  | 'record-payment'
  | 'payment-records'
  | 'outstanding-dues'
  | 'reports'
  | 'settings';

export interface EstateSettings {
  estateName: string;
  estateAddress: string;
  activePeriod: string;
  securityDuesTarget: number;
  developmentFeeTarget: number;
  roadLevyTarget: number;
  receiptPrefix: string;
  selfRegistrationEnabled?: boolean;
  selfRegistrationCode?: string;
  updatedAt?: unknown;
}

export interface PublicRegistrationConfig {
  enabled: boolean;
  estateName: string;
  estateAddress: string;
  activePeriod: string;
  securityDuesTarget: number;
  developmentFeeTarget: number;
  roadLevyTarget: number;
  receiptPrefix: string;
  requireCode: boolean;
}

export const APARTMENT_TYPES = [
  'Duplex',
  '1 Bedroom Apartment',
  '2 Bedroom Apartment',
  '3 Bedroom Apartment',
  'Bungalow',
  'Self Contained',
  'Other',
] as const;

export const HOUSEHOLD_RELATIONSHIPS = [
  'Spouse',
  'Child',
  'Parent',
  'Sibling',
  'Relative',
  'Domestic Staff',
  'Co-Tenant / Flatmate',
  'Other',
] as const;

export interface Resident {
  id: string;
  fullName: string;
  phone: string;
  houseNumber: string;
  blockStreet: string;
  apartmentType?: string;
  occupancyType?: OccupancyType;
  householdSize?: number;
  householdMembers?: string[];
  email: string;
  dateRegistered: string;
  createdByUid: string;
  selfRegistered?: boolean;
  approvalStatus?: ApprovalStatus;
  registrationCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  residentId: string;
  residentUid?: string;
  residentName: string;
  houseNumber: string;
  blockStreet: string;
  receiptNumber: string;
  category: PaymentCategory;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  paymentPeriod: string;
  remarks: string;
  transferReceiptId?: string;
  transferReceiptName?: string;
  recordedByUid: string;
  recordedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentSubmission {
  id: string;
  residentId: string;
  residentUid: string;
  residentName: string;
  houseNumber: string;
  blockStreet: string;
  category: PaymentCategory;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  paymentPeriod: string;
  remarks: string;
  transferReceiptId?: string;
  transferReceiptName?: string;
  status: ApprovalStatus;
  adminNote?: string;
  approvedPaymentId?: string;
  approvedReceiptNumber?: string;
  replacesPaymentId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransferReceipt {
  id: string;
  residentUid: string;
  residentId: string;
  residentName: string;
  houseNumber: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataUrl: string;
  uploadedAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  paymentId: string;
  receiptNumber: string;
  residentId: string;
  residentName: string;
  summary: string;
  previousAmount?: number;
  newAmount?: number;
  previousCategory?: string;
  newCategory?: string;
  performedByUid: string;
  performedByEmail: string;
  createdAt?: unknown;
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: 'admin';
  createdAt?: unknown;
}

export interface AdminInvite {
  id: string;
  email: string;
  addedByUid: string;
  addedByEmail: string;
  createdAt?: unknown;
}

export interface ResidentDuesSummary {
  resident: Resident;
  securityPaid: number;
  developmentPaid: number;
  roadLevyPaid: number;
  totalPaid: number;
  securityBalance: number;
  developmentBalance: number;
  roadLevyBalance: number;
  totalBalance: number;
  status: PaymentStatus;
  lastPaymentDate: string | null;
  paymentCount: number;
  securityPaidMonths: string[];
  otherPaidPeriods: string[];
}
