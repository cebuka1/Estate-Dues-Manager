import type { EstateSettings, PaymentRecord, PaymentStatus, Resident, ResidentDuesSummary } from '../types/estate';

export const DEFAULT_ESTATE_SETTINGS: EstateSettings = {
  estateName: 'GOODNESS ESTATE OKE-IRA LAGOS',
  estateAddress: 'Oke-Ira, Lagos',
  activePeriod: 'January–December 2027',
  securityDuesTarget: 60000,
  developmentFeeTarget: 40000,
  roadLevyTarget: 25000,
  receiptPrefix: 'EGE',
  selfRegistrationEnabled: false,
  selfRegistrationCode: '',
};

// Synchronized validation constants matching firebase-blueprint.json
export const FIELD_LIMITS = {
  estateNameMin: 2,
  estateNameMax: 120,
  estateAddressMax: 200,
  activePeriodMin: 2,
  activePeriodMax: 60,
  paymentPeriodMax: 500,
  receiptPrefixMin: 2,
  receiptPrefixMax: 12,
  receiptPrefixPattern: /^[A-Z0-9-]+$/,
  fullNameMin: 2,
  fullNameMax: 120,
  phoneMin: 5,
  phoneMax: 30,
  houseNumberMin: 1,
  houseNumberMax: 40,
  blockStreetMin: 1,
  blockStreetMax: 80,
  apartmentTypeMax: 60,
  householdSizeMin: 1,
  householdSizeMax: 50,
  householdMembersMaxCount: 20,
  householdMemberEntryMax: 160,
  householdMemberNameMax: 100,
  emailMax: 120,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  transactionRefMax: 80,
  remarksMax: 300,
  registrationCodeMax: 40,
  transferReceiptFileNameMax: 120,
  transferReceiptDataUrlMax: 250000,
  maxAmount: 1000000000,
};

export function formatNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe % 1) > 0.001;
  return `₦${new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

export function formatNairaAscii(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `NGN ${new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

export function getTodayISODate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateDisplay(dateStr: string): string {
  if (!dateStr || !FIELD_LIMITS.datePattern.test(dateStr)) {
    return dateStr || '—';
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatTimestampDisplay(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const d = (ts as { toDate: () => Date }).toDate();
    return new Intl.DateTimeFormat('en-NG', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  }
  if (ts instanceof Date) {
    return ts.toLocaleString('en-NG');
  }
  return String(ts);
}

const MONTH_INDEX_MAP: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

export function isResidentApproved(resident: Resident): boolean {
  return !resident.approvalStatus || resident.approvalStatus === 'approved';
}

export function splitPaymentPeriods(periodStr: string | undefined): string[] {
  if (!periodStr) return [];
  return periodStr
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function getPeriodSortKey(period: string): number {
  const match = period.trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (match) {
    const mIdx = MONTH_INDEX_MAP[match[1].toLowerCase()];
    const yr = Number(match[2]);
    if (mIdx !== undefined && Number.isFinite(yr)) {
      return yr * 100 + mIdx;
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

export function computeResidentSummaries(
  residents: Resident[],
  payments: PaymentRecord[],
  settings: EstateSettings,
  periodFilter?: string
): ResidentDuesSummary[] {
  const hasExplicitPeriodFilter = Boolean(periodFilter && periodFilter !== 'ALL');
  const secTarget = Math.max(0, Number(settings.securityDuesTarget) || 0);
  const devTarget = Math.max(0, Number(settings.developmentFeeTarget) || 0);
  const roadTarget = Math.max(0, Number(settings.roadLevyTarget) || 0);

  const paymentsByResident = new Map<string, PaymentRecord[]>();
  for (const p of payments) {
    if (hasExplicitPeriodFilter && periodFilter) {
      const periodParts = splitPaymentPeriods(p.paymentPeriod);
      if (p.paymentPeriod !== periodFilter && !periodParts.includes(periodFilter)) {
        continue;
      }
    }
    const list = paymentsByResident.get(p.residentId) || [];
    list.push(p);
    paymentsByResident.set(p.residentId, list);
  }

  return residents.map((resident) => {
    const resPayments = paymentsByResident.get(resident.id) || [];
    let securityPaid = 0;
    let developmentPaid = 0;
    let roadLevyPaid = 0;
    let lastPaymentDate: string | null = null;
    const securityPeriodSet = new Set<string>();
    const otherPeriodSet = new Set<string>();

    for (const p of resPayments) {
      const periodParts = splitPaymentPeriods(p.paymentPeriod);
      if (p.category === 'Security Dues') {
        securityPaid += p.amount;
        for (const part of periodParts) {
          securityPeriodSet.add(part);
        }
      } else if (p.category === 'Development Fee') {
        developmentPaid += p.amount;
        for (const part of periodParts) {
          otherPeriodSet.add(part);
        }
      } else if (p.category === 'Road Levy') {
        roadLevyPaid += p.amount;
        for (const part of periodParts) {
          otherPeriodSet.add(part);
        }
      }
      if (!lastPaymentDate || p.paymentDate > lastPaymentDate) {
        lastPaymentDate = p.paymentDate;
      }
    }

    const securityPaidMonths = Array.from(securityPeriodSet).sort((a, b) => {
      const ka = getPeriodSortKey(a);
      const kb = getPeriodSortKey(b);
      if (ka !== kb) return ka - kb;
      return a.localeCompare(b);
    });

    const otherPaidPeriods = Array.from(otherPeriodSet).filter(
      (p) => !securityPeriodSet.has(p)
    );

    const totalPaid = securityPaid + developmentPaid + roadLevyPaid;
    const securityBalance = Math.max(0, secTarget - securityPaid);
    const developmentBalance = Math.max(0, devTarget - developmentPaid);
    const roadLevyBalance = Math.max(0, roadTarget - roadLevyPaid);
    const totalBalance = securityBalance + developmentBalance + roadLevyBalance;

    let status: PaymentStatus = 'Outstanding';
    if (totalBalance === 0 && (secTarget + devTarget + roadTarget > 0 || totalPaid > 0)) {
      status = 'Paid';
    } else if (totalPaid > 0) {
      status = 'Partially Paid';
    }

    return {
      resident,
      securityPaid,
      developmentPaid,
      roadLevyPaid,
      totalPaid,
      securityBalance,
      developmentBalance,
      roadLevyBalance,
      totalBalance,
      status,
      lastPaymentDate,
      paymentCount: resPayments.length,
      securityPaidMonths,
      otherPaidPeriods,
    };
  });
}
