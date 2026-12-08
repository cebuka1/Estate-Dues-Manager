import { useState } from 'react';
import { FIELD_LIMITS } from '../lib/formatters';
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

const MONTHLY_OPTIONS = Array.from(
  { length: MONTHLY_END_YEAR - MONTHLY_START_YEAR + 1 },
  (_, idx) => MONTHLY_START_YEAR + idx
).flatMap((year) => MONTHS.map((m) => `${m} ${year}`));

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
  const monthIdx = parsedParts[1] && parsedParts[1] >= 1 && parsedParts[1] <= 12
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

  const [customMode, setCustomMode] = useState<boolean>(
    Boolean(value && !presetSet.has(value) && value !== activePeriod && !extraOptions.includes(value))
  );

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

        {(mode === 'all' || mode === 'monthly') && (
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
          maxLength={FIELD_LIMITS.activePeriodMax}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter custom period..."
          className={className}
        />
      )}
    </div>
  );
}
