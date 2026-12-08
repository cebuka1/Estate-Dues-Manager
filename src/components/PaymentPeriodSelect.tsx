import { useState } from 'react';
import { FIELD_LIMITS, getPeriodSortKey, splitPaymentPeriods } from '../lib/formatters';
import type { PaymentCategory } from '../types/estate';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const ANNUAL_OPTIONS = [
  'January–December 2027',
  'January–December 2028',
  'January–December 2029',
];

const HALF_YEAR_OPTIONS = [
  'January–June 2027',
  'July–December 2027',
  'January–June 2028',
  'July–December 2028',
];

const QUARTERLY_OPTIONS = [
  'Q1 2027 (Jan–Mar)',
  'Q2 2027 (Apr–Jun)',
  'Q3 2027 (Jul–Sep)',
  'Q4 2027 (Oct–Dec)',
];

const MONTHLY_START_YEAR = 2027;
const MONTHLY_END_YEAR = Math.max(2028, new Date().getFullYear() + 2);

const MONTHLY_YEARS = Array.from(
  { length: MONTHLY_END_YEAR - MONTHLY_START_YEAR + 1 },
  (_, idx) => MONTHLY_START_YEAR + idx
);

const MONTHLY_OPTIONS = MONTHLY_YEARS.flatMap((year) =>
  MONTHS.map((m) => `${m} ${year}`)
);

const ONE_OFF_OPTIONS = ['One-Off'];

const CUSTOM_SENTINEL = '__CUSTOM__';

export type PeriodSelectMode = 'all' | 'monthly' | 'annual' | 'one-off';

export function getDefaultPeriodForCategory(
  category: PaymentCategory,
  paymentDate: string,
  activePeriod?: string
): string {
  if (category === 'Development Fee') {
    return 'One-Off';
  }

  const parsedParts = paymentDate.split('-').map(Number);
  const rawYear =
    parsedParts[0] && parsedParts[0] >= 2020
      ? parsedParts[0]
      : new Date().getFullYear();
  const year = Math.max(MONTHLY_START_YEAR, rawYear);
  const monthIdx =
    parsedParts[1] && parsedParts[1] >= 1 && parsedParts[1] <= 12
      ? parsedParts[1] - 1
      : new Date().getMonth();

  if (category === 'Security Dues') {
    if (rawYear < MONTHLY_START_YEAR) {
      return `${MONTHS[0]} ${MONTHLY_START_YEAR}`;
    }
    return `${MONTHS[monthIdx]} ${year}`;
  }

  // Road Levy (Annually)
  const candidate = `January–December ${year}`;
  if (ANNUAL_OPTIONS.includes(candidate)) {
    return candidate;
  }
  return activePeriod || candidate;
}

interface PaymentPeriodSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  activePeriod?: string;
  extraOptions?: string[];
  mode?: PeriodSelectMode;
  className?: string;
}

export function PaymentPeriodSelect({
  value,
  onChange,
  activePeriod,
  extraOptions = [],
  mode = 'all',
  className = 'w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F3D2E]/20 focus:border-[#0F3D2E]',
}: PaymentPeriodSelectProps) {
  const allowedPresets =
    mode === 'monthly'
      ? MONTHLY_OPTIONS
      : mode === 'annual'
      ? ANNUAL_OPTIONS
      : mode === 'one-off'
      ? ONE_OFF_OPTIONS
      : [
          ...ONE_OFF_OPTIONS,
          ...ANNUAL_OPTIONS,
          ...HALF_YEAR_OPTIONS,
          ...QUARTERLY_OPTIONS,
          ...MONTHLY_OPTIONS,
        ];

  const presetSet = new Set(allowedPresets);

  const initialParts = splitPaymentPeriods(value);
  const hasUnknownMonthlyParts =
    mode === 'monthly' &&
    value.trim() !== '' &&
    initialParts.some((part) => !presetSet.has(part));

  const [customMode, setCustomMode] = useState<boolean>(
    mode === 'monthly'
      ? hasUnknownMonthlyParts
      : Boolean(value && !presetSet.has(value) && value !== activePeriod && !extraOptions.includes(value))
  );

  const initialYearMatch = value.match(/\b(20\d{2})\b/);
  const initialYear =
    initialYearMatch && MONTHLY_YEARS.includes(Number(initialYearMatch[1]))
      ? Number(initialYearMatch[1])
      : MONTHLY_START_YEAR;
  const [pickerYear, setPickerYear] = useState<number>(initialYear);

  if (mode === 'one-off') {
    return (
      <div className="space-y-1">
        <div className="w-full px-3.5 py-2.5 text-sm bg-neutral-50 border border-neutral-300 rounded-lg text-neutral-800 font-medium">
          One-Off
        </div>
        <p className="text-xs text-neutral-500">
          Development Fee is recorded as a one-time payment.
        </p>
      </div>
    );
  }

  if (mode === 'monthly') {
    const selectedMonths = initialParts.filter((part) => presetSet.has(part));
    const selectedSet = new Set(selectedMonths);
    const monthsInActiveYear = MONTHS.map((m) => `${m} ${pickerYear}`);
    const allInYearSelected = monthsInActiveYear.every((m) => selectedSet.has(m));

    const commitSelection = (nextSet: Set<string>) => {
      const sorted = Array.from(nextSet).sort((a, b) => {
        const ka = getPeriodSortKey(a);
        const kb = getPeriodSortKey(b);
        if (ka !== kb) return ka - kb;
        return a.localeCompare(b);
      });
      onChange(sorted.join(', '));
    };

    const toggleMonth = (label: string) => {
      const next = new Set(selectedSet);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      commitSelection(next);
    };

    const toggleFullYear = () => {
      const next = new Set(selectedSet);
      if (allInYearSelected) {
        for (const m of monthsInActiveYear) next.delete(m);
      } else {
        for (const m of monthsInActiveYear) next.add(m);
      }
      commitSelection(next);
    };

    if (customMode) {
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-neutral-500">Custom Period</span>
            <button
              type="button"
              onClick={() => {
                setCustomMode(false);
                if (!selectedMonths.length) {
                  onChange(`${MONTHS[0]} ${pickerYear}`);
                }
              }}
              className="text-xs font-medium text-[#0F3D2E] hover:underline cursor-pointer"
            >
              Back to Month Selector
            </button>
          </div>
          <input
            type="text"
            required
            maxLength={FIELD_LIMITS.paymentPeriodMax}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter custom period..."
            className={className}
          />
        </div>
      );
    }

    return (
      <div className="border border-neutral-300 rounded-lg p-3 bg-neutral-50/60 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-neutral-200/70 p-0.5 rounded-md">
            {MONTHLY_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setPickerYear(yr)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  pickerYear === yr
                    ? 'bg-white text-neutral-900 shadow-2xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleFullYear}
              className="text-xs font-medium text-[#0F3D2E] hover:underline whitespace-nowrap cursor-pointer"
            >
              {allInYearSelected ? `Clear ${pickerYear}` : `Select All ${pickerYear} (12)`}
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomMode(true);
              }}
              className="text-xs text-neutral-600 hover:text-neutral-900 hover:underline whitespace-nowrap cursor-pointer"
            >
              Custom Period
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1.5">
          {MONTHS.map((monthName) => {
            const label = `${monthName} ${pickerYear}`;
            const isSelected = selectedSet.has(label);
            return (
              <button
                key={label}
                type="button"
                onClick={() => toggleMonth(label)}
                className={`py-2 px-2 text-xs rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-[#0F3D2E] text-white border-[#0F3D2E] font-semibold'
                    : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {monthName.slice(0, 3)}
              </button>
            );
          })}
        </div>

        <div className="flex items-start justify-between gap-3 text-xs pt-0.5">
          <div className="text-neutral-600 leading-relaxed">
            {selectedMonths.length === 0 ? (
              <span className="text-amber-700 font-medium">
                Select at least one month for Security Dues.
              </span>
            ) : (
              <>
                <span className="font-semibold text-neutral-800">
                  Selected ({selectedMonths.length} {selectedMonths.length === 1 ? 'month' : 'months'}):
                </span>{' '}
                <span>{selectedMonths.join(', ')}</span>
              </>
            )}
          </div>
          {selectedMonths.length > 1 && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-xs text-neutral-500 hover:text-red-700 shrink-0 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>
    );
  }

  const customExtras =
    mode === 'all'
      ? Array.from(
          new Set(
            [activePeriod, ...extraOptions].filter(
              (p): p is string => Boolean(p && p.trim() && !presetSet.has(p))
            )
          )
        )
      : [];

  const isPresetOrKnown = presetSet.has(value) || customExtras.includes(value);
  const selectValue = customMode || !isPresetOrKnown ? CUSTOM_SENTINEL : value;

  return (
    <div className="space-y-2">
      <select
        value={selectValue}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === CUSTOM_SENTINEL) {
            setCustomMode(true);
            if (isPresetOrKnown) {
              onChange('');
            }
          } else {
            setCustomMode(false);
            onChange(picked);
          }
        }}
        className={className}
      >
        {customExtras.length > 0 && (
          <optgroup label="Current / Saved">
            {customExtras.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </optgroup>
        )}

        {mode === 'all' && (
          <optgroup label="One-Time">
            {ONE_OFF_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </optgroup>
        )}

        {(mode === 'all' || mode === 'annual') && (
          <optgroup label="Annual">
            {ANNUAL_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </optgroup>
        )}

        {mode === 'all' && (
          <>
            <optgroup label="Half-Year">
              {HALF_YEAR_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </optgroup>

            <optgroup label="Quarterly">
              {QUARTERLY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </optgroup>
          </>
        )}

        {mode === 'all' && (
          <optgroup label="Monthly">
            {MONTHLY_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </optgroup>
        )}

        <option value={CUSTOM_SENTINEL}>Custom Period...</option>
      </select>

      {(customMode || !isPresetOrKnown) && (
        <input
          type="text"
          required
          maxLength={FIELD_LIMITS.paymentPeriodMax}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter custom period..."
          className={className}
        />
      )}
    </div>
  );
}
