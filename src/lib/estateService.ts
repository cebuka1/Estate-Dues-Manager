import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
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
  PaymentCategory,
  PaymentMethod,
  PaymentRecord,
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

  // Ensure admin profile exists in /admins/{uid}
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

export async function initializeDefaultSettingsIfMissing(): Promise<void> {
  const path = 'settings/estate';
  try {
    const ref = doc(db, 'settings', 'estate');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...DEFAULT_ESTATE_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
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
  const payload = {
    estateName: settings.estateName.trim().slice(0, FIELD_LIMITS.estateNameMax),
    estateAddress: settings.estateAddress.trim().slice(0, FIELD_LIMITS.estateAddressMax),
    activePeriod: settings.activePeriod.trim().slice(0, FIELD_LIMITS.activePeriodMax),
    securityDuesTarget: Math.max(0, Number(settings.securityDuesTarget) || 0),
    developmentFeeTarget: Math.max(0, Number(settings.developmentFeeTarget) || 0),
    roadLevyTarget: Math.max(0, Number(settings.roadLevyTarget) || 0),
    receiptPrefix: prefix.slice(0, FIELD_LIMITS.receiptPrefixMax) || 'EGE',
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'settings', 'estate'), payload);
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
  email: string;
  dateRegistered: string;
}

export async function createResident(input: ResidentInput, user: User): Promise<string> {
  const residentId = generateDocId('res');
  const path = `residents/${residentId}`;
  const payload = {
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
    apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    dateRegistered: input.dateRegistered,
    createdByUid: user.uid,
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

export async function updateResident(residentId: string, input: ResidentInput): Promise<void> {
  const path = `residents/${residentId}`;
  const payload = {
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    houseNumber: input.houseNumber.trim().slice(0, FIELD_LIMITS.houseNumberMax),
    blockStreet: input.blockStreet.trim().slice(0, FIELD_LIMITS.blockStreetMax),
    apartmentType: input.apartmentType.trim().slice(0, FIELD_LIMITS.apartmentTypeMax),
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
  const cleanPeriod = input.paymentPeriod.trim().slice(0, FIELD_LIMITS.activePeriodMax);
  const cleanRemarks = input.remarks.trim().slice(0, FIELD_LIMITS.remarksMax);
  const amountNum = Number(input.amount);

  // Duplicate transaction reference protection (hard block)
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

  // Same-day identical payment guard (soft warning unless confirmed)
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
      tx.set(paymentRef, {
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
      });

      const logRef = doc(db, 'auditLogs', logId);
      tx.set(logRef, {
        action: 'CREATE',
        paymentId,
        receiptNumber: generatedReceipt,
        residentId: input.resident.id,
        residentName: input.resident.fullName.slice(0, FIELD_LIMITS.fullNameMax),
        summary: `Recorded ${input.category} payment of ₦${amountNum.toLocaleString('en-NG')} via ${input.paymentMethod} for ${cleanPeriod}.`,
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
  const cleanPeriod = updates.paymentPeriod.trim().slice(0, FIELD_LIMITS.activePeriodMax);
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
    summary: `Deleted ${payment.category} payment ${payment.receiptNumber} of ₦${payment.amount.toLocaleString('en-NG')}.${reasonNote}`.slice(0, 400),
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

export async function addAdminInvite(emailToInvite: string, user: User): Promise<void> {
  const normalized = emailToInvite.trim().toLowerCase();
  const path = `adminInvites/${normalized}`;
  try {
    await setDoc(doc(db, 'adminInvites', normalized), {
      email: normalized,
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

export async function seedSampleEstateData(user: User, settings: EstateSettings): Promise<void> {
  const batch = writeBatch(db);
  const period = settings.activePeriod || DEFAULT_ESTATE_SETTINGS.activePeriod;
  const prefix = (settings.receiptPrefix || 'EGE').toUpperCase().replace(/[^A-Z0-9-]/g, '');

  const sampleResidents = [
    {
      id: 'res_sample_1',
      fullName: 'Chukwuemeka Okafor',
      phone: '0803 412 8890',
      houseNumber: 'House 12',
      blockStreet: 'Block A, Palm Avenue',
      apartmentType: 'Duplex',
      email: 'c.okafor@example.ng',
      dateRegistered: '2026-01-10',
    },
    {
      id: 'res_sample_2',
      fullName: 'Amina Bello',
      phone: '0809 221 5401',
      houseNumber: 'House 4',
      blockStreet: 'Block B, Acacia Close',
      apartmentType: '3 Bedroom Apartment',
      email: 'amina.bello@example.ng',
      dateRegistered: '2026-02-04',
    },
    {
      id: 'res_sample_3',
      fullName: 'Oluwaseun Adeyemi',
      phone: '0812 770 3319',
      houseNumber: 'House 19',
      blockStreet: 'Block A, Palm Avenue',
      apartmentType: '2 Bedroom Apartment',
      email: 'seun.adeyemi@example.ng',
      dateRegistered: '2026-03-18',
    },
    {
      id: 'res_sample_4',
      fullName: 'Ngozi Eze',
      phone: '0706 558 1902',
      houseNumber: 'House 7',
      blockStreet: 'Block C, Cedar Crescent',
      apartmentType: 'Bungalow',
      email: '',
      dateRegistered: '2026-05-22',
    },
    {
      id: 'res_sample_5',
      fullName: 'Ibrahim Danjuma',
      phone: '0805 634 9021',
      houseNumber: 'House 15',
      blockStreet: 'Block B, Acacia Close',
      apartmentType: 'Self Contained',
      email: 'ibrahim.d@example.ng',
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const secTarget = settings.securityDuesTarget || 60000;
  const devTarget = settings.developmentFeeTarget || 40000;
  const roadTarget = settings.roadLevyTarget || 25000;

  const samplePayments = [
    {
      id: 'pay_sample_1',
      resident: sampleResidents[0],
      receiptNumber: `${prefix}-2026-0001`,
      category: 'Security Dues' as PaymentCategory,
      amount: secTarget,
      paymentDate: '2026-11-12',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'TRF-8841209',
      remarks: 'Full annual security dues settled',
    },
    {
      id: 'pay_sample_2',
      resident: sampleResidents[0],
      receiptNumber: `${prefix}-2026-0002`,
      category: 'Development Fee' as PaymentCategory,
      amount: devTarget,
      paymentDate: '2026-11-15',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'TRF-8849102',
      remarks: 'Full annual development levy',
    },
    {
      id: 'pay_sample_3',
      resident: sampleResidents[0],
      receiptNumber: `${prefix}-2026-0003`,
      category: 'Road Levy' as PaymentCategory,
      amount: roadTarget,
      paymentDate: '2026-11-18',
      paymentMethod: 'Bank Transfer' as PaymentMethod,
      transactionRef: 'TRF-8853014',
      remarks: 'Full annual road maintenance levy',
    },
    {
      id: 'pay_sample_4',
      resident: sampleResidents[1],
      receiptNumber: `${prefix}-2026-0004`,
      category: 'Security Dues' as PaymentCategory,
      amount: secTarget,
      paymentDate: '2026-11-28',
      paymentMethod: 'POS' as PaymentMethod,
      transactionRef: 'POS-409182',
      remarks: 'Paid at estate gate office',
    },
    {
      id: 'pay_sample_5',
      resident: sampleResidents[2],
      receiptNumber: `${prefix}-2026-0005`,
      category: 'Security Dues' as PaymentCategory,
      amount: Math.round(secTarget / 2),
      paymentDate: '2026-12-03',
      paymentMethod: 'Cash' as PaymentMethod,
      transactionRef: '',
      remarks: 'First installment (50%)',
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
      paymentPeriod: period,
      remarks: p.remarks,
      recordedByUid: user.uid,
      recordedByEmail: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'meta', 'receiptCounter'), {
    lastSequence: 5,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sample_seed');
  }
}
