import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  runTransaction,
  writeBatch,
  deleteDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from './firebase';
import { DEFAULT_ESTATE_SETTINGS, FIELD_LIMITS } from './formatters';
import type {
  AdminInvite,
  AdminUser,
  AuditLogEntry,
  EstateSettings,
  OccupancyType,
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentSubmission,
  PublicRegistrationConfig,
  Resident,
  TransferReceipt,
} from '../types/estate';
import type { PreparedTransferReceipt } from './receiptUpload';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ebusco29@gmail.com';

export class DuplicatePaymentError extends Error {
  public readonly isHardBlock: boolean;
  public readonly existingReceiptNumber: string;

  constructor(message: string, isHardBlock: boolean, existingReceiptNumber: string) {
    super(message);
    this.name = 'DuplicatePaymentError';
    this.isHardBlock = isHardBlock;
    this.existingReceiptNumber = existingReceiptNumber;
  }
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function ensureAdminAccess(user: User): Promise<boolean> {
  if (!user.email || !user.emailVerified) {
    return false;
  }
  const email = user.email.toLowerCase();
  const isOwner = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let authorized = isOwner;

  if (!authorized) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      if (adminSnap.exists()) {
        authorized = true;
      } else {
        const inviteSnap = await getDoc(doc(db, 'adminInvites', email));
        if (inviteSnap.exists()) {
          authorized = true;
        } else if (user.email !== email) {
          const inviteExactSnap = await getDoc(doc(db, 'adminInvites', user.email));
          if (inviteExactSnap.exists()) {
            authorized = true;
          }
        }
      }
    } catch {
      return false;
    }
  }

  if (!authorized) {
    return false;
  }

  try {
    const adminRef = doc(db, 'admins', user.uid);
    const existingAdmin = await getDoc(adminRef);
    if (!existingAdmin.exists()) {
      await setDoc(adminRef, {
        email: user.email,
        displayName: (user.displayName || user.email.split('@')[0] || 'Administrator').slice(0, 120),
        role: 'admin',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }

  return true;
}

function buildPublicConfigPayload(source: Partial<EstateSettings>) {
  const cleanName = (source.estateName || DEFAULT_ESTATE_SETTINGS.estateName)
    .trim()
    .slice(0, FIELD_LIMITS.estateNameMax);
  const cleanCode = (source.selfRegistrationCode || '').trim();
  const prefix = (source.receiptPrefix || DEFAULT_ESTATE_SETTINGS.receiptPrefix)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, FIELD_LIMITS.receiptPrefixMax) || 'EGE';

  return {
    enabled: Boolean(source.selfRegistrationEnabled),
    estateName: cleanName || DEFAULT_ESTATE_SETTINGS.estateName,
    estateAddress: (source.estateAddress || '').trim().slice(0, FIELD_LIMITS.estateAddressMax),
    activePeriod: (source.activePeriod || DEFAULT_ESTATE_SETTINGS.activePeriod)
      .trim()
      .slice(0, FIELD_LIMITS.activePeriodMax),
    securityDuesTarget: Math.max(0, Number(source.securityDuesTarget ?? DEFAULT_ESTATE_SETTINGS.securityDuesTarget) || 0),
    developmentFeeTarget: Math.max(0, Number(source.developmentFeeTarget ?? DEFAULT_ESTATE_SETTINGS.developmentFeeTarget) || 0),
    roadLevyTarget: Math.max(0, Number(source.roadLevyTarget ?? DEFAULT_ESTATE_SETTINGS.roadLevyTarget) || 0),
    receiptPrefix: prefix,
    requireCode: cleanCode.length > 0,
    updatedAt: serverTimestamp(),
  };
}

export async function initializeDefaultSettingsIfMissing(): Promise<void> {
  const path = 'settings/estate';
  try {
    const ref = doc(db, 'settings', 'estate');
    const snap = await getDoc(ref);
    const pubRef = doc(db, 'publicConfig', 'registration');
    const pubSnap = await getDoc(pubRef);

    if (!snap.exists()) {
      await setDoc(ref, {
        ...DEFAULT_ESTATE_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    }

    const currentData = snap.exists()
      ? ({ ...DEFAULT_ESTATE_SETTINGS, ...(snap.data() as Partial<EstateSettings>) })
      : DEFAULT_ESTATE_SETTINGS;

    if (!pubSnap.exists() || pubSnap.data().securityDuesTarget === undefined) {
      await setDoc(pubRef, buildPublicConfigPayload(currentData));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribePublicRegistrationConfig(
  onData: (config: PublicRegistrationConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'publicConfig', 'registration'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<PublicRegistrationConfig>;
        onData({
          enabled: Boolean(data.enabled),
          estateName: data.estateName || DEFAULT_ESTATE_SETTINGS.estateName,
          estateAddress: data.estateAddress ?? DEFAULT_ESTATE_SETTINGS.estateAddress,
          activePeriod: data.activePeriod || DEFAULT_ESTATE_SETTINGS.activePeriod,
          securityDuesTarget: Number(data.securityDuesTarget ?? DEFAULT_ESTATE_SETTINGS.securityDuesTarget),
          developmentFeeTarget: Number(data.developmentFeeTarget ?? DEFAULT_ESTATE_SETTINGS.developmentFeeTarget),
          roadLevyTarget: Number(data.roadLevyTarget ?? DEFAULT_ESTATE_SETTINGS.roadLevyTarget),
          receiptPrefix: data.receiptPrefix || DEFAULT_ESTATE_SETTINGS.receiptPrefix,
          requireCode: Boolean(data.requireCode),
        });
      } else {
        onData({
          enabled: false,
          estateName: DEFAULT_ESTATE_SETTINGS.estateName,
          estateAddress: DEFAULT_ESTATE_SETTINGS.estateAddress,
          activePeriod: DEFAULT_ESTATE_SETTINGS.activePeriod,
          securityDuesTarget: DEFAULT_ESTATE_SETTINGS.securityDuesTarget,
          developmentFeeTarget: DEFAULT_ESTATE_SETTINGS.developmentFeeTarget,
          roadLevyTarget: DEFAULT_ESTATE_SETTINGS.roadLevyTarget,
          receiptPrefix: DEFAULT_ESTATE_SETTINGS.receiptPrefix,
          requireCode: false,
        });
      }
    },
    () => {
      onData({
        enabled: false,
        estateName: DEFAULT_ESTATE_SETTINGS.estateName,
        estateAddress: DEFAULT_ESTATE_SETTINGS.estateAddress,
        activePeriod: DEFAULT_ESTATE_SETTINGS.activePeriod,
        securityDuesTarget: DEFAULT_ESTATE_SETTINGS.securityDuesTarget,
        developmentFeeTarget: DEFAULT_ESTATE_SETTINGS.developmentFeeTarget,
        roadLevyTarget: DEFAULT_ESTATE_SETTINGS.roadLevyTarget,
        receiptPrefix: DEFAULT_ESTATE_SETTINGS.receiptPrefix,
        requireCode: false,
      });
    }
  );
}

export function subscribeEstateSettings(
  onData: (settings: EstateSettings) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'settings/estate';
  return onSnapshot(
    doc(db, 'settings', 'estate'),
    (snap) => {
      if (snap.exists()) {
        onData({
          ...DEFAULT_ESTATE_SETTINGS,
          ...(snap.data() as Partial<EstateSettings>),
        });
      } else {
        onData(DEFAULT_ESTATE_SETTINGS);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeResidents(
  onData: (residents: Resident[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'residents';
  const q = query(collection(db, path), orderBy('fullName', 'asc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items: Resident[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Resident, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeOwnResident(
  uid: string,
  onData: (resident: Resident | null) => void
): Unsubscribe {
  const q = query(
    collection(db, 'residents'),
    where('createdByUid', '==', uid),
    limit(1)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null);
      } else {
        const d = snap.docs[0];
        onData({
          id: d.id,
          ...(d.data() as Omit<Resident, 'id'>),
        });
      }
    },
    () => {
      onData(null);
    }
  );
}

export function subscribePayments(
  onData: (payments: PaymentRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'payments';
  const q = query(collection(db, path), orderBy('paymentDate', 'desc'), limit(1000));
  return onSnapshot(
    q,
    (snap) => {
      const items: PaymentRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PaymentRecord, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeResidentApprovedPayments(
  uid: string,
  onData: (payments: PaymentRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'payments'),
    where('residentUid', '==', uid),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: PaymentRecord[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentRecord, 'id'>),
        }))
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
      onData(items);
    },
    () => {
      onData([]);
    }
  );
}

export function subscribePaymentSubmissions(
  onData: (submissions: PaymentSubmission[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'paymentSubmissions';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items: PaymentSubmission[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PaymentSubmission, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeResidentPaymentSubmissions(
  uid: string,
  onData: (submissions: PaymentSubmission[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'paymentSubmissions'),
    where('residentUid', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: PaymentSubmission[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentSubmission, 'id'>),
        }))
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
      onData(items);
    },
    () => {
      onData([]);
    }
  );
}

export function subscribeAuditLogs(
  onData: (logs: AuditLogEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'auditLogs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items: AuditLogEntry[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLogEntry, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeAdmins(
  onData: (admins: AdminUser[], invites: AdminInvite[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  let latestAdmins: AdminUser[] = [];
  let latestInvites: AdminInvite[] = [];

  const unsubAdmins = onSnapshot(
    query(collection(db, 'admins'), limit(50)),
    (snap) => {
      latestAdmins = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminUser, 'id'>) }));
      onData(latestAdmins, latestInvites);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'admins');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubInvites = onSnapshot(
    query(collection(db, 'adminInvites'), limit(50)),
    (snap) => {
      latestInvites = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminInvite, 'id'>) }));
      onData(latestAdmins, latestInvites);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'adminInvites');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubAdmins();
    unsubInvites();
  };
}

export async function saveEstateSettings(settings: EstateSettings): Promise<void> {
  const prefix = settings.receiptPrefix.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const cleanName = settings.estateName.trim().slice(0, FIELD_LIMITS.estateNameMax);
  const selfRegEnabled = Boolean(settings.selfRegistrationEnabled);
  const selfRegCode = (settings.selfRegistrationCode || '')
    .trim()
    .slice(0, FIELD_LIMITS.registrationCodeMax);

  const payload = {
    estateName: cleanName,
    estateAddress: settings.estateAddress.trim().slice(0, FIELD_LIMITS.estateAddressMax),
    activePeriod: settings.activePeriod.trim().slice(0, FIELD_LIMITS.activePeriodMax),
    securityDuesTarget: Math.max(0, Number(settings.securityDuesTarget) || 0),
    developmentFeeTarget: Math.max(0, Number(settings.developmentFeeTarget) || 0),
    roadLevyTarget: Math.max(0, Number(settings.roadLevyTarget) || 0),
    receiptPrefix: prefix.slice(0, FIELD_LIMITS.receiptPrefixMax) || 'EGE',
    selfRegistrationEnabled: selfRegEnabled,
    selfRegistrationCode: selfRegCode,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'estate'), payload);
    batch.set(doc(db, 'publicConfig', 'registration'), buildPublicConfigPayload(payload));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/estate');
  }
}

export interface ResidentInput {
  fullName: string;
  phone: string;
  houseNumber: string;
  blockStreet: string;
  apartmentType: string;
  occupancyType?: OccupancyType;
  householdSize?: number;
  householdMembers?: string[];
  email: string;
  dateRegistered: string;
}

function sanitizeHouseholdFields(input: {
  occupancyType?: OccupancyType;
  householdSize?: number;
  householdMembers?: string[];
}): {
  occupancyType: OccupancyType;
  householdSize: number;
  householdMembers: string[];
} {
  const occupancyType: OccupancyType =
    input.occupancyType === 'Landlord' || input.occupancyType === 'Tenant'
      ? input.occupancyType
      : 'Tenant';

  const cleanMembers = (input.householdMembers || [])
    .map((m) => m.trim().slice(0, FIELD_LIMITS.householdMemberEntryMax))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.householdMembersMaxCount);

  const minSize = Math.max(FIELD_LIMITS.householdSizeMin, 1 + cleanMembers.length);
  const rawSize = Math.round(Number(input.householdSize) || minSize);
  const householdSize = Math.min(
    FIELD_LIMITS.householdSizeMax,
    Math.max(minSize, rawSize)
  );

  return {
    occupancyType,
    householdSize,
    householdMembers: cleanMembers,
  };
}

export async function createResident(input: ResidentInput, user: User): Promise<string> {
  const residentId = generateDocId('res');
  const path = `residents/${residentId}`;
  const household = sanitizeHouseholdFields(input);
  const payload = {
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
    apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
    occupancyType: household.occupancyType,
    householdSize: household.householdSize,
    householdMembers: household.householdMembers,
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    dateRegistered: input.dateRegistered,
    createdByUid: user.uid,
    approvalStatus: 'approved',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'residents', residentId), payload);
    return residentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchOwnResidentRecord(uid: string): Promise<Resident | null> {
  try {
    const q = query(
      collection(db, 'residents'),
      where('createdByUid', '==', uid),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return {
      id: d.id,
      ...(d.data() as Omit<Resident, 'id'>),
    };
  } catch {
    return null;
  }
}

export async function selfRegisterResident(
  input: ResidentInput & { registrationCode?: string },
  user: User
): Promise<Resident> {
  const residentId = generateDocId('res');
  const cleanCode = (input.registrationCode || '').trim().slice(0, FIELD_LIMITS.registrationCodeMax);
  const household = sanitizeHouseholdFields(input);
  const payload: Record<string, unknown> = {
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
    apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
    occupancyType: household.occupancyType,
    householdSize: household.householdSize,
    householdMembers: household.householdMembers,
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    dateRegistered: input.dateRegistered,
    createdByUid: user.uid,
    selfRegistered: true,
    approvalStatus: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanCode) {
    payload.registrationCode = cleanCode;
  }

  try {
    await setDoc(doc(db, 'residents', residentId), payload);
    return {
      id: residentId,
      fullName: payload.fullName as string,
      phone: payload.phone as string,
      houseNumber: payload.houseNumber as string,
      blockStreet: payload.blockStreet as string,
      apartmentType: payload.apartmentType as string,
      occupancyType: household.occupancyType,
      householdSize: household.householdSize,
      householdMembers: household.householdMembers,
      email: payload.email as string,
      dateRegistered: payload.dateRegistered as string,
      createdByUid: user.uid,
      selfRegistered: true,
      approvalStatus: 'pending',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      throw new Error(
        'Registration could not be completed. Please verify the estate registration code or confirm with estate management that self-registration is enabled.'
      );
    }
    handleFirestoreError(err, OperationType.CREATE, `residents/${residentId}`);
  }
}

export async function updateOwnPendingResident(
  residentId: string,
  input: Omit<ResidentInput, 'dateRegistered'>
): Promise<void> {
  const path = `residents/${residentId}`;
  const household = sanitizeHouseholdFields(input);
  try {
    await updateDoc(doc(db, 'residents', residentId), {
      fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
      phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
      houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
      blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
      apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
      occupancyType: household.occupancyType,
      householdSize: household.householdSize,
      householdMembers: household.householdMembers,
      email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
      approvalStatus: 'pending',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setResidentApprovalStatus(
  residentId: string,
  approvalStatus: 'approved' | 'rejected'
): Promise<void> {
  const path = `residents/${residentId}`;
  try {
    await updateDoc(doc(db, 'residents', residentId), {
      approvalStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateResident(residentId: string, input: ResidentInput): Promise<void> {
  const path = `residents/${residentId}`;
  const household = sanitizeHouseholdFields(input);
  const payload = {
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
    apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
    occupancyType: household.occupancyType,
    householdSize: household.householdSize,
    householdMembers: household.householdMembers,
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    dateRegistered: input.dateRegistered,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'residents', residentId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteResidentAndPayments(
  resident: Resident,
  residentPayments: PaymentRecord[],
  reason: string,
  user: User
): Promise<void> {
  const batch = writeBatch(db);
  const reasonNote = reason.trim() ? ` Reason: ${reason.trim()}` : '';

  for (const payment of residentPayments) {
    batch.delete(doc(db, 'payments', payment.id));
    const logId = generateDocId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      action: 'DELETE',
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      residentId: resident.id,
      residentName: resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
      summary: `Removed ${payment.category} payment ${payment.receiptNumber} (₦${payment.amount.toLocaleString('en-NG')}) when resident ${resident.fullName} was deleted.${reasonNote}`.slice(0, 400),
      previousAmount: payment.amount,
      previousCategory: payment.category,
      performedByUid: user.uid,
      performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
    });
  }

  batch.delete(doc(db, 'residents', resident.id));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `residents/${resident.id}`);
  }
}

export interface PaymentInput {
  resident: Resident;
  category: PaymentCategory;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  paymentPeriod: string;
  remarks: string;
}

export async function recordPaymentWithReceipt(
  input: PaymentInput,
  settings: EstateSettings,
  existingPayments: PaymentRecord[],
  user: User,
  allowDuplicateOverride = false
): Promise<PaymentRecord> {
  const cleanRef = input.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax);
  const cleanPeriod = input.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax);
  const cleanRemarks = input.remarks.trim().slice(0, FIELD_LIMITS.remarksMax);
  const amountNum = Number(input.amount);

  if (cleanRef.length > 0) {
    const refMatch = existingPayments.find(
      (p) => p.transactionRef.trim().toLowerCase() === cleanRef.toLowerCase()
    );
    if (refMatch) {
      throw new DuplicatePaymentError(
        `Transaction reference "${cleanRef}" has already been recorded on receipt ${refMatch.receiptNumber}.`,
        true,
        refMatch.receiptNumber
      );
    }
  }

  if (!allowDuplicateOverride) {
    const sameDayMatch = existingPayments.find(
      (p) =>
        p.residentId === input.resident.id &&
        p.category === input.category &&
        p.paymentPeriod === cleanPeriod &&
        p.amount === amountNum &&
        p.paymentDate === input.paymentDate
    );
    if (sameDayMatch) {
      throw new DuplicatePaymentError(
        `An identical ${input.category} payment of ₦${amountNum.toLocaleString('en-NG')} for ${input.resident.fullName} on ${input.paymentDate} already exists (${sameDayMatch.receiptNumber}).`,
        false,
        sameDayMatch.receiptNumber
      );
    }
  }

  const paymentId = generateDocId('pay');
  const logId = generateDocId('log');
  const year = input.paymentDate.slice(0, 4) || String(new Date().getFullYear());
  const prefix = (settings.receiptPrefix || 'EGE').toUpperCase().replace(/[^A-Z0-9-]/g, '');

  const residentUid = input.resident.selfRegistered ? input.resident.createdByUid : undefined;

  try {
    const receiptNumber = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'meta', 'receiptCounter');
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists()
        ? Number(counterSnap.data().lastSequence || 0) + 1
        : 1;

      const generatedReceipt = `${prefix}-${year}-${String(nextSeq).padStart(4, '0')}`;

      tx.set(counterRef, {
        lastSequence: nextSeq,
        updatedAt: serverTimestamp(),
      });

      const paymentRef = doc(db, 'payments', paymentId);
      const paymentDoc: Record<string, unknown> = {
        residentId: input.resident.id,
        residentName: input.resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
        houseNumber: input.resident.houseNumber.slice(0, FIELD_LIMITS.houseNumberMax),
        blockStreet: input.resident.blockStreet.slice(0, FIELD_LIMITS.blockStreetMax),
        receiptNumber: generatedReceipt,
        category: input.category,
        amount: amountNum,
        paymentDate: input.paymentDate,
        paymentMethod: input.paymentMethod,
        transactionRef: cleanRef,
        paymentPeriod: cleanPeriod,
        remarks: cleanRemarks,
        recordedByUid: user.uid,
        recordedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (residentUid) {
        paymentDoc.residentUid = residentUid;
      }
      tx.set(paymentRef, paymentDoc);

      const logRef = doc(db, 'auditLogs', logId);
      tx.set(logRef, {
        action: 'CREATE',
        paymentId,
        receiptNumber: generatedReceipt,
        residentId: input.resident.id,
        residentName: input.resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
        summary: `Recorded ${input.category} payment of ₦${amountNum.toLocaleString('en-NG')} via ${input.paymentMethod} for ${cleanPeriod}.`.slice(0, 400),
        newAmount: amountNum,
        newCategory: input.category,
        performedByUid: user.uid,
        performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
        createdAt: serverTimestamp(),
      });

      return generatedReceipt;
    });

    return {
      id: paymentId,
      residentId: input.resident.id,
      ...(residentUid ? { residentUid } : {}),
      residentName: input.resident.fullName,
      houseNumber: input.resident.houseNumber,
      blockStreet: input.resident.blockStreet,
      receiptNumber,
      category: input.category,
      amount: amountNum,
      paymentDate: input.paymentDate,
      paymentMethod: input.paymentMethod,
      transactionRef: cleanRef,
      paymentPeriod: cleanPeriod,
      remarks: cleanRemarks,
      recordedByUid: user.uid,
      recordedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }
}

export async function uploadTransferReceipt(
  resident: Resident,
  file: PreparedTransferReceipt,
  user: User
): Promise<{ transferReceiptId: string; transferReceiptName: string }> {
  const receiptId = generateDocId('trf');
  const cleanName = file.fileName
    .trim()
    .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);
  try {
    await setDoc(doc(db, 'transferReceipts', receiptId), {
      residentUid: user.uid,
      residentId: resident.id,
      residentName: resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
      houseNumber: resident.houseNumber.slice(0, FIELD_LIMITS.houseNumberMax),
      fileName: cleanName || 'transfer-receipt',
      mimeType: file.mimeType,
      dataUrl: file.dataUrl,
      uploadedAt: serverTimestamp(),
    });
    return {
      transferReceiptId: receiptId,
      transferReceiptName: cleanName || 'transfer-receipt',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transferReceipts/${receiptId}`);
  }
}

export async function fetchTransferReceipt(
  receiptId: string
): Promise<TransferReceipt | null> {
  const path = `transferReceipts/${receiptId}`;
  try {
    const snap = await getDoc(doc(db, 'transferReceipts', receiptId));
    if (!snap.exists()) return null;
    return {
      id: snap.id,
      ...(snap.data() as Omit<TransferReceipt, 'id'>),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function submitResidentPayment(
  input: PaymentInput & {
    replacesPaymentId?: string;
    transferReceiptId?: string;
    transferReceiptName?: string;
  },
  user: User
): Promise<string> {
  const submissionId = generateDocId('sub');
  const payload: Record<string, unknown> = {
    residentId: input.resident.id,
    residentUid: user.uid,
    residentName: input.resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
    houseNumber: input.resident.houseNumber.slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.resident.blockStreet.slice(0, FIELD_LIMITS.blockStreetMax),
    category: input.category,
    amount: Number(input.amount),
    paymentDate: input.paymentDate,
    paymentMethod: input.paymentMethod,
    transactionRef: input.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax),
    paymentPeriod: input.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax),
    remarks: input.remarks.trim().slice(0, FIELD_LIMITS.remarksMax),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.replacesPaymentId) {
    payload.replacesPaymentId = input.replacesPaymentId;
  }
  if (input.transferReceiptId) {
    payload.transferReceiptId = input.transferReceiptId;
    payload.transferReceiptName = (input.transferReceiptName || 'transfer-receipt')
      .trim()
      .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);
  }

  try {
    await setDoc(doc(db, 'paymentSubmissions', submissionId), payload);
    return submissionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `paymentSubmissions/${submissionId}`);
  }
}

export async function updateResidentPaymentSubmission(
  submissionId: string,
  updates: {
    category: PaymentCategory;
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    transactionRef: string;
    paymentPeriod: string;
    remarks: string;
    transferReceiptId?: string;
    transferReceiptName?: string;
  }
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      category: updates.category,
      amount: Number(updates.amount),
      paymentDate: updates.paymentDate,
      paymentMethod: updates.paymentMethod,
      transactionRef: updates.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax),
      paymentPeriod: updates.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax),
      remarks: updates.remarks.trim().slice(0, FIELD_LIMITS.remarksMax),
      status: 'pending',
      updatedAt: serverTimestamp(),
    };
    if (updates.transferReceiptId) {
      payload.transferReceiptId = updates.transferReceiptId;
      payload.transferReceiptName = (updates.transferReceiptName || 'transfer-receipt')
        .trim()
        .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);
    }
    await updateDoc(doc(db, 'paymentSubmissions', submissionId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `paymentSubmissions/${submissionId}`);
  }
}

export async function deleteResidentPaymentSubmission(submissionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'paymentSubmissions', submissionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `paymentSubmissions/${submissionId}`);
  }
}

export async function approvePaymentSubmission(
  submission: PaymentSubmission,
  settings: EstateSettings,
  existingPayments: PaymentRecord[],
  user: User,
  adminNote = ''
): Promise<void> {
  const cleanRef = submission.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax);
  const cleanPeriod = submission.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax);
  const cleanRemarks = submission.remarks.trim().slice(0, FIELD_LIMITS.remarksMax);
  const amountNum = Number(submission.amount);
  const cleanNote = adminNote.trim().slice(0, FIELD_LIMITS.remarksMax);

  if (cleanRef.length > 0) {
    const refMatch = existingPayments.find(
      (p) =>
        p.id !== submission.replacesPaymentId &&
        p.transactionRef.trim().toLowerCase() === cleanRef.toLowerCase()
    );
    if (refMatch) {
      throw new DuplicatePaymentError(
        `Transaction reference "${cleanRef}" already exists on receipt ${refMatch.receiptNumber}.`,
        true,
        refMatch.receiptNumber
      );
    }
  }

  const logId = generateDocId('log');
  const year = submission.paymentDate.slice(0, 4) || String(new Date().getFullYear());
  const prefix = (settings.receiptPrefix || 'EGE').toUpperCase().replace(/[^A-Z0-9-]/g, '');

  try {
    await runTransaction(db, async (tx) => {
      const subRef = doc(db, 'paymentSubmissions', submission.id);

      if (submission.replacesPaymentId) {
        const targetRef = doc(db, 'payments', submission.replacesPaymentId);
        const targetSnap = await tx.get(targetRef);
        if (!targetSnap.exists()) {
          throw new Error('The original payment record could not be found.');
        }
        const existingData = targetSnap.data() as Omit<PaymentRecord, 'id'>;

        const targetUpdate: Record<string, unknown> = {
          residentUid: submission.residentUid,
          residentName: submission.residentName.slice(0, FIELD_LIMITS.fullNameMax),
          houseNumber: submission.houseNumber.slice(0, FIELD_LIMITS.houseNumberMax),
          blockStreet: submission.blockStreet.slice(0, FIELD_LIMITS.blockStreetMax),
          category: submission.category,
          amount: amountNum,
          paymentDate: submission.paymentDate,
          paymentMethod: submission.paymentMethod,
          transactionRef: cleanRef,
          paymentPeriod: cleanPeriod,
          remarks: cleanRemarks,
          updatedAt: serverTimestamp(),
        };
        if (submission.transferReceiptId) {
          targetUpdate.transferReceiptId = submission.transferReceiptId;
          targetUpdate.transferReceiptName = (
            submission.transferReceiptName || 'transfer-receipt'
          )
            .trim()
            .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);
        }
        tx.update(targetRef, targetUpdate);

        tx.set(doc(db, 'auditLogs', logId), {
          action: 'UPDATE',
          paymentId: submission.replacesPaymentId,
          receiptNumber: existingData.receiptNumber,
          residentId: submission.residentId,
          residentName: submission.residentName.slice(0, FIELD_LIMITS.fullNameMax),
          summary: `Approved resident update to ${existingData.receiptNumber}: ₦${existingData.amount.toLocaleString('en-NG')} (${existingData.category}) -> ₦${amountNum.toLocaleString('en-NG')} (${submission.category}) for ${cleanPeriod}.`.slice(0, 400),
          previousAmount: existingData.amount,
          newAmount: amountNum,
          previousCategory: existingData.category,
          newCategory: submission.category,
          performedByUid: user.uid,
          performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
        });

        const subUpdate: Record<string, unknown> = {
          status: 'approved',
          approvedPaymentId: submission.replacesPaymentId,
          approvedReceiptNumber: existingData.receiptNumber,
          updatedAt: serverTimestamp(),
        };
        if (cleanNote) subUpdate.adminNote = cleanNote;
        tx.update(subRef, subUpdate);
      } else {
        const counterRef = doc(db, 'meta', 'receiptCounter');
        const counterSnap = await tx.get(counterRef);
        const nextSeq = counterSnap.exists()
          ? Number(counterSnap.data().lastSequence || 0) + 1
          : 1;
        const generatedReceipt = `${prefix}-${year}-${String(nextSeq).padStart(4, '0')}`;

        tx.set(counterRef, {
          lastSequence: nextSeq,
          updatedAt: serverTimestamp(),
        });

        const paymentId = generateDocId('pay');
        const paymentPayload: Record<string, unknown> = {
          residentId: submission.residentId,
          residentUid: submission.residentUid,
          residentName: submission.residentName.slice(0, FIELD_LIMITS.fullNameMax),
          houseNumber: submission.houseNumber.slice(0, FIELD_LIMITS.houseNumberMax),
          blockStreet: submission.blockStreet.slice(0, FIELD_LIMITS.blockStreetMax),
          receiptNumber: generatedReceipt,
          category: submission.category,
          amount: amountNum,
          paymentDate: submission.paymentDate,
          paymentMethod: submission.paymentMethod,
          transactionRef: cleanRef,
          paymentPeriod: cleanPeriod,
          remarks: cleanRemarks,
          recordedByUid: user.uid,
          recordedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (submission.transferReceiptId) {
          paymentPayload.transferReceiptId = submission.transferReceiptId;
          paymentPayload.transferReceiptName = (
            submission.transferReceiptName || 'transfer-receipt'
          )
            .trim()
            .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);
        }
        tx.set(doc(db, 'payments', paymentId), paymentPayload);

        tx.set(doc(db, 'auditLogs', logId), {
          action: 'CREATE',
          paymentId,
          receiptNumber: generatedReceipt,
          residentId: submission.residentId,
          residentName: submission.residentName.slice(0, FIELD_LIMITS.fullNameMax),
          summary: `Approved resident-submitted ${submission.category} payment of ₦${amountNum.toLocaleString('en-NG')} via ${submission.paymentMethod} for ${cleanPeriod}.`.slice(0, 400),
          newAmount: amountNum,
          newCategory: submission.category,
          performedByUid: user.uid,
          performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
        });

        const subUpdate: Record<string, unknown> = {
          status: 'approved',
          approvedPaymentId: paymentId,
          approvedReceiptNumber: generatedReceipt,
          updatedAt: serverTimestamp(),
        };
        if (cleanNote) subUpdate.adminNote = cleanNote;
        tx.update(subRef, subUpdate);
      }
    });
  } catch (err) {
    if (err instanceof DuplicatePaymentError) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `paymentSubmissions/${submission.id}`);
  }
}

export async function rejectPaymentSubmission(
  submissionId: string,
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'paymentSubmissions', submissionId), {
      status: 'rejected',
      adminNote: adminNote.trim().slice(0, FIELD_LIMITS.remarksMax) || 'Declined by administrator',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `paymentSubmissions/${submissionId}`);
  }
}

export async function updatePaymentWithAudit(
  existingPayment: PaymentRecord,
  updates: {
    category: PaymentCategory;
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    transactionRef: string;
    paymentPeriod: string;
    remarks: string;
  },
  reason: string,
  user: User
): Promise<void> {
  const batch = writeBatch(db);
  const paymentRef = doc(db, 'payments', existingPayment.id);
  const logId = generateDocId('log');
  const logRef = doc(db, 'auditLogs', logId);

  const amountNum = Number(updates.amount);
  const cleanRef = updates.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax);
  const cleanPeriod = updates.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax);
  const cleanRemarks = updates.remarks.trim().slice(0, FIELD_LIMITS.remarksMax);

  batch.update(paymentRef, {
    category: updates.category,
    amount: amountNum,
    paymentDate: updates.paymentDate,
    paymentMethod: updates.paymentMethod,
    transactionRef: cleanRef,
    paymentPeriod: cleanPeriod,
    remarks: cleanRemarks,
    updatedAt: serverTimestamp(),
  });

  const reasonNote = reason.trim() ? ` Reason: ${reason.trim()}` : '';
  batch.set(logRef, {
    action: 'UPDATE',
    paymentId: existingPayment.id,
    receiptNumber: existingPayment.receiptNumber,
    residentId: existingPayment.residentId,
    residentName: existingPayment.residentName,
    summary: `Updated ${existingPayment.receiptNumber} from ₦${existingPayment.amount.toLocaleString('en-NG')} (${existingPayment.category}) to ₦${amountNum.toLocaleString('en-NG')} (${updates.category}).${reasonNote}`.slice(0, 400),
    previousAmount: existingPayment.amount,
    newAmount: amountNum,
    previousCategory: existingPayment.category,
    newCategory: updates.category,
    performedByUid: user.uid,
    performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${existingPayment.id}`);
  }
}

export async function deletePaymentWithAudit(
  payment: PaymentRecord,
  reason: string,
  user: User
): Promise<void> {
  const batch = writeBatch(db);
  const paymentRef = doc(db, 'payments', payment.id);
  const logId = generateDocId('log');
  const logRef = doc(db, 'auditLogs', logId);

  batch.delete(paymentRef);
  const reasonNote = reason.trim() ? ` Reason: ${reason.trim()}` : '';
  batch.set(logRef, {
    action: 'DELETE',
    paymentId: payment.id,
    receiptNumber: payment.receiptNumber,
    residentId: payment.residentId,
    residentName: payment.residentName,
    summary: `Deleted payment ${payment.receiptNumber} (₦${payment.amount.toLocaleString('en-NG')} for ${payment.category}).${reasonNote}`.slice(0, 400),
    previousAmount: payment.amount,
    previousCategory: payment.category,
    performedByUid: user.uid,
    performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `payments/${payment.id}`);
  }
}

export async function addAdminInvite(email: string, user: User): Promise<void> {
  const cleanEmail = email.trim().toLowerCase().slice(0, 120);
  if (!cleanEmail) return;
  const path = `adminInvites/${cleanEmail}`;
  try {
    await setDoc(doc(db, 'adminInvites', cleanEmail), {
      email: cleanEmail,
      addedByUid: user.uid,
      addedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeAdminInvite(email: string): Promise<void> {
  const path = `adminInvites/${email}`;
  try {
    await deleteDoc(doc(db, 'adminInvites', email));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export const FIREBASE_CONSOLE_DATA_URL =
  'https://console.firebase.google.com/project/gen-lang-client-0812802612/firestore/databases/ai-studio-dcffa217-5886-4425-bccf-902666204b19/data';

const DEMO_RESIDENT_SIGNATURES = [
  { fullName: 'Chukwuemeka Okafor', email: 'c.okafor@example.ng', houseNumber: 'House 4', blockStreet: 'Block A, Palm Close' },
  { fullName: 'Adebayo Balogun', email: 'a.balogun@example.ng', houseNumber: 'House 7', blockStreet: 'Block A, Palm Close' },
  { fullName: 'Ngozi Eze', email: 'ngozi.eze@example.ng', houseNumber: 'House 11', blockStreet: 'Block B, Cedar Crescent' },
  { fullName: 'Ibrahim Musa', email: 'i.musa@example.ng', houseNumber: 'House 15', blockStreet: 'Block C, Acacia Drive' },
  { fullName: 'Funke Adeyemi', email: 'funke.adeyemi@example.ng', houseNumber: 'House 19', blockStreet: 'Block C, Acacia Drive' },
];

const DEMO_PAYMENT_REFS = new Set([
  'NIP-984120045',
  'NIP-984190112',
  'POS-441082',
  'NIP-992014518',
]);

const DEMO_PAYMENT_REMARKS = new Set([
  'Full security dues settled',
  'Estate gatehouse upgrade',
  'Settled at estate office',
  'Part payment (balance pending)',
  'First two months paid',
]);

export interface DemoRecordsMatch {
  demoResidents: Resident[];
  demoPayments: PaymentRecord[];
  demoSubmissions: PaymentSubmission[];
}

export function identifyDemoRecords(
  residents: Resident[],
  payments: PaymentRecord[],
  submissions: PaymentSubmission[] = []
): DemoRecordsMatch {
  const demoResidents = residents.filter((r) => {
    const email = r.email.trim().toLowerCase();
    const fullName = r.fullName.trim().toLowerCase();
    const house = r.houseNumber.trim().toLowerCase();
    const block = r.blockStreet.trim().toLowerCase();
    return DEMO_RESIDENT_SIGNATURES.some(
      (sig) =>
        email === sig.email.toLowerCase() ||
        (fullName === sig.fullName.toLowerCase() &&
          house === sig.houseNumber.toLowerCase() &&
          block === sig.blockStreet.toLowerCase())
    );
  });

  const demoResidentIds = new Set(demoResidents.map((r) => r.id));

  const demoPayments = payments.filter((p) => {
    if (demoResidentIds.has(p.residentId)) return true;
    const ref = p.transactionRef.trim().toUpperCase();
    const remarks = p.remarks.trim();
    return (
      (ref.length > 0 && DEMO_PAYMENT_REFS.has(ref)) ||
      (remarks.length > 0 && DEMO_PAYMENT_REMARKS.has(remarks))
    );
  });

  const demoSubmissions = submissions.filter((s) => demoResidentIds.has(s.residentId));

  return { demoResidents, demoPayments, demoSubmissions };
}

type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;

async function commitOperationsInChunks(ops: BatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function clearDemoEstateRecords(
  residents: Resident[],
  payments: PaymentRecord[],
  submissions: PaymentSubmission[],
  user: User
): Promise<{
  deletedResidents: number;
  deletedPayments: number;
  deletedSubmissions: number;
}> {
  const { demoResidents, demoPayments, demoSubmissions } = identifyDemoRecords(
    residents,
    payments,
    submissions
  );

  const ops: BatchOp[] = [];
  const transferReceiptIds = new Set<string>();

  for (const payment of demoPayments) {
    if (payment.transferReceiptId) {
      transferReceiptIds.add(payment.transferReceiptId);
    }
    ops.push((batch) => {
      batch.delete(doc(db, 'payments', payment.id));
      const logId = generateDocId('log');
      batch.set(doc(db, 'auditLogs', logId), {
        action: 'DELETE',
        paymentId: payment.id,
        receiptNumber: payment.receiptNumber,
        residentId: payment.residentId,
        residentName: payment.residentName.slice(0, FIELD_LIMITS.fullNameMax),
        summary: `Cleared demo payment ${payment.receiptNumber} (₦${payment.amount.toLocaleString('en-NG')} for ${payment.category}).`.slice(
          0,
          400
        ),
        previousAmount: payment.amount,
        previousCategory: payment.category,
        performedByUid: user.uid,
        performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
        createdAt: serverTimestamp(),
      });
    });
  }

  for (const sub of demoSubmissions) {
    if (sub.transferReceiptId) {
      transferReceiptIds.add(sub.transferReceiptId);
    }
    ops.push((batch) => {
      batch.delete(doc(db, 'paymentSubmissions', sub.id));
    });
  }

  for (const receiptId of transferReceiptIds) {
    ops.push((batch) => {
      batch.delete(doc(db, 'transferReceipts', receiptId));
    });
  }

  for (const resident of demoResidents) {
    ops.push((batch) => {
      batch.delete(doc(db, 'residents', resident.id));
    });
  }

  if (ops.length === 0) {
    return { deletedResidents: 0, deletedPayments: 0, deletedSubmissions: 0 };
  }

  try {
    await commitOperationsInChunks(ops);
    return {
      deletedResidents: demoResidents.length,
      deletedPayments: demoPayments.length,
      deletedSubmissions: demoSubmissions.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'clearDemoEstateRecords');
  }
}

export async function clearAllEstateRecords(user: User): Promise<{
  deletedResidents: number;
  deletedPayments: number;
  deletedSubmissions: number;
  deletedTransferReceipts: number;
}> {
  try {
    const [resSnap, paySnap, subSnap, receiptSnap] = await Promise.all([
      getDocs(collection(db, 'residents')),
      getDocs(collection(db, 'payments')),
      getDocs(collection(db, 'paymentSubmissions')),
      getDocs(collection(db, 'transferReceipts')),
    ]);

    const ops: BatchOp[] = [];

    for (const payDoc of paySnap.docs) {
      const p = payDoc.data() as Partial<PaymentRecord>;
      const receiptNumber =
        typeof p.receiptNumber === 'string' && p.receiptNumber.length >= 3
          ? p.receiptNumber
          : 'CLEARED';
      const residentId =
        typeof p.residentId === 'string' && p.residentId.length >= 1
          ? p.residentId
          : 'cleared_resident';
      const residentName =
        typeof p.residentName === 'string' && p.residentName.length >= 2
          ? p.residentName
          : 'Resident';
      const amount = typeof p.amount === 'number' ? p.amount : 0;
      const category = typeof p.category === 'string' ? p.category : 'Security Dues';

      ops.push((batch) => {
        batch.delete(payDoc.ref);
        const logId = generateDocId('log');
        batch.set(doc(db, 'auditLogs', logId), {
          action: 'DELETE',
          paymentId: payDoc.id,
          receiptNumber: receiptNumber.slice(0, 40),
          residentId: residentId.slice(0, 128),
          residentName: residentName.slice(0, FIELD_LIMITS.fullNameMax),
          summary: `Cleared payment ${receiptNumber} (₦${amount.toLocaleString('en-NG')} for ${category}) during estate ledger reset.`.slice(
            0,
            400
          ),
          previousAmount: amount,
          previousCategory: category.slice(0, 40),
          performedByUid: user.uid,
          performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
        });
      });
    }

    for (const subDoc of subSnap.docs) {
      ops.push((batch) => {
        batch.delete(subDoc.ref);
      });
    }

    for (const receiptDoc of receiptSnap.docs) {
      ops.push((batch) => {
        batch.delete(receiptDoc.ref);
      });
    }

    for (const resDoc of resSnap.docs) {
      ops.push((batch) => {
        batch.delete(resDoc.ref);
      });
    }

    if (ops.length > 0) {
      await commitOperationsInChunks(ops);
    }

    return {
      deletedResidents: resSnap.size,
      deletedPayments: paySnap.size,
      deletedSubmissions: subSnap.size,
      deletedTransferReceipts: receiptSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'clearAllEstateRecords');
  }
}
