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
} from '../types/estate';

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

export async function submitResidentPayment(
  input: PaymentInput & { replacesPaymentId?: string },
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
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'paymentSubmissions', submissionId), {
      category: updates.category,
      amount: Number(updates.amount),
      paymentDate: updates.paymentDate,
      paymentMethod: updates.paymentMethod,
      transactionRef: updates.transactionRef.trim().slice(0, FIELD_LIMITS.transactionRefMax),
      paymentPeriod: updates.paymentPeriod.trim().slice(0, FIELD_LIMITS.paymentPeriodMax),
      remarks: updates.remarks.trim().slice(0, FIELD_LIMITS.remarksMax),
      status: 'pending',
      updatedAt: serverTimestamp(),
    });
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

        tx.update(targetRef, {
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
        });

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
        tx.set(doc(db, 'payments', paymentId), {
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
        });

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

export async function seedSampleEstateData(
  user: User,
  settings: EstateSettings
): Promise<void> {
  const prefix = (settings.receiptPrefix || 'EGE').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const period = settings.activePeriod || DEFAULT_ESTATE_SETTINGS.activePeriod;
  const batch = writeBatch(db);

  const sampleResidents = [
    {
      id: generateDocId('res'),
      fullName: 'Chukwuemeka Okafor',
      phone: '0803 412 8890',
      houseNumber: 'House 4',
      blockStreet: 'Block A, Palm Close',
      apartmentType: 'Duplex',
      email: 'c.okafor@example.ng',
      dateRegistered: '2026-01-10',
    },
    {
      id: generateDocId('res'),
      fullName: 'Adebayo Balogun',
      phone: '0805 771 2034',
      houseNumber: 'House 7',
      blockStreet: 'Block A, Palm Close',
      apartmentType: '3 Bedroom Apartment',
      email: 'a.balogun@example.ng',
      dateRegistered: '2026-02-04',
    },
    {
      id: generateDocId('res'),
      fullName: 'Ngozi Eze',
      phone: '0809 224 5109',
      houseNumber: 'House 11',
      blockStreet: 'Block B, Cedar Crescent',
      apartmentType: 'Bungalow',
      email: 'ngozi.eze@example.ng',
      dateRegistered: '2026-03-18',
    },
    {
      id: generateDocId('res'),
      fullName: 'Ibrahim Musa',
      phone: '0802 910 3345',
      houseNumber: 'House 15',
      blockStreet: 'Block C, Acacia Drive',
      apartmentType: '2 Bedroom Apartment',
      email: 'i.musa@example.ng',
      dateRegistered: '2026-05-22',
    },
    {
      id: generateDocId('res'),
      fullName: 'Funke Adeyemi',
      phone: '0813 608 7721',
      houseNumber: 'House 19',
      blockStreet: 'Block C, Acacia Drive',
      apartmentType: '1 Bedroom Apartment',
      email: 'funke.adeyemi@example.ng',
      dateRegistered: '2026-08-14',
    },
  ];

  for (const r of sampleResidents) {
    batch.set(doc(db, 'residents', r.id), {
      fullName: r.fullName,
      phone: r.phone,
      houseNumber: r.houseNumber,
      blockStreet: r.blockStreet,
      apartmentType: r.apartmentType,
      email: r.email,
      dateRegistered: r.dateRegistered,
      createdByUid: user.uid,
      approvalStatus: 'approved',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const samplePayments = [
    {
      id: generateDocId('pay'),
      resident: sampleResidents[0],
      receiptNumber: `${prefix}-2027-0001`,
      category: 'Security Dues' as PaymentCategory,
      amount: 60000,
      paymentDate: '2027-01-12',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'NIP-984120045',
      paymentPeriod: 'January 2027',
      remarks: 'Full security dues settled',
    },
    {
      id: generateDocId('pay'),
      resident: sampleResidents[0],
      receiptNumber: `${prefix}-2027-0002`,
      category: 'Development Fee' as PaymentCategory,
      amount: 40000,
      paymentDate: '2027-01-15',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'NIP-984190112',
      paymentPeriod: 'One-Off',
      remarks: 'Estate gatehouse upgrade',
    },
    {
      id: generateDocId('pay'),
      resident: sampleResidents[1],
      receiptNumber: `${prefix}-2027-0003`,
      category: 'Security Dues' as PaymentCategory,
      amount: 60000,
      paymentDate: '2027-01-18',
      paymentMethod: 'POS' as PaymentMethod,
      transactionRef: 'POS-441082',
      paymentPeriod: 'January 2027',
      remarks: 'Settled at estate office',
    },
    {
      id: generateDocId('pay'),
      resident: sampleResidents[1],
      receiptNumber: `${prefix}-2027-0004`,
      category: 'Development Fee' as PaymentCategory,
      amount: 20000,
      paymentDate: '2027-01-28',
      paymentMethod: 'Cash' as PaymentMethod,
      transactionRef: '',
      paymentPeriod: 'One-Off',
      remarks: 'Part payment (balance pending)',
    },
    {
      id: generateDocId('pay'),
      resident: sampleResidents[2],
      receiptNumber: `${prefix}-2027-0005`,
      category: 'Security Dues' as PaymentCategory,
      amount: 30000,
      paymentDate: '2027-02-03',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'NIP-992014518',
      paymentPeriod: 'January 2027, February 2027',
      remarks: 'First two months paid',
    },
  ];

  for (const p of samplePayments) {
    batch.set(doc(db, 'payments', p.id), {
      residentId: p.resident.id,
      residentName: p.resident.fullName,
      houseNumber: p.resident.houseNumber,
      blockStreet: p.resident.blockStreet,
      receiptNumber: p.receiptNumber,
      category: p.category,
      amount: p.amount,
      paymentDate: p.paymentDate,
      paymentMethod: p.paymentMethod,
      transactionRef: p.transactionRef,
      paymentPeriod: p.paymentPeriod || period,
      remarks: p.remarks,
      recordedByUid: user.uid,
      recordedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logId = generateDocId('log');
    batch.set(doc(db, 'auditLogs', logId), {
      action: 'CREATE',
      paymentId: p.id,
      receiptNumber: p.receiptNumber,
      residentId: p.resident.id,
      residentName: p.resident.fullName,
      summary: `Initial sample record: ${p.category} ₦${p.amount.toLocaleString('en-NG')}.`,
      newAmount: p.amount,
      newCategory: p.category,
      performedByUid: user.uid,
      performedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'meta', 'receiptCounter'), {
    lastSequence: 5,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedSampleEstateData');
  }
}
