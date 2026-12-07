import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { EstateSettings, PaymentRecord, Resident, ResidentDuesSummary } from '../types/estate';
import { formatDateDisplay, formatNaira, getTodayISODate } from '../lib/formatters';
import { exportToCsv, exportToExcel } from '../lib/exportUtils';

type ReportKind =
  | 'daily'
  | 'monthly'
  | 'annual'
  | 'security'
  | 'development'
  | 'road'
  | 'outstanding';

interface ReportsViewProps {
  residents: Resident[];
  payments: PaymentRecord[];
  summaries: ResidentDuesSummary[];
  settings: EstateSettings;
}

export function ReportsView({
  payments,
  summaries,
  settings,
}: ReportsViewProps) {
  const [reportType, setReportType] = useState<ReportKind>('daily');
  const [selectedDay, setSelectedDay] = useState<string>(getTodayISODate());
  const [selectedMonth, setSelectedMonth] = useState<string>(getTodayISODate().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(getTodayISODate().slice(0, 4));

  const reportData = useMemo(() => {
    if (reportType === 'daily') {
      const items = payments.filter((p) => !selectedDay || p.paymentDate === selectedDay);
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: `Daily Collections (${selectedDay ? formatDateDisplay(selectedDay) : 'All Days'})`,
        sheetName: 'Daily Collections',
        totalLabel: 'Total Collected',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Category', 'Method', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.category,
          p.paymentMethod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    if (reportType === 'monthly') {
      const items = payments.filter(
        (p) => !selectedMonth || p.paymentDate.startsWith(selectedMonth)
      );
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: `Monthly Collections (${selectedMonth || 'All Months'})`,
        sheetName: 'Monthly Collections',
        totalLabel: 'Monthly Total',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Category', 'Method', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.category,
          p.paymentMethod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    if (reportType === 'annual') {
      const items = payments.filter(
        (p) => !selectedYear || p.paymentDate.startsWith(selectedYear)
      );
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: `Annual Collections (${selectedYear || 'All Years'})`,
        sheetName: 'Annual Collections',
        totalLabel: 'Annual Total',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Category', 'Period', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.category,
          p.paymentPeriod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    if (reportType === 'security') {
      const items = payments.filter((p) => p.category === 'Security Dues');
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: 'Security Dues Collection Report',
        sheetName: 'Security Dues',
        totalLabel: 'Security Dues Total',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Period', 'Method', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.paymentPeriod,
          p.paymentMethod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    if (reportType === 'development') {
      const items = payments.filter((p) => p.category === 'Development Fee');
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: 'Development Fee Collection Report',
        sheetName: 'Development Fees',
        totalLabel: 'Development Fees Total',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Period', 'Method', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.paymentPeriod,
          p.paymentMethod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    if (reportType === 'road') {
      const items = payments.filter((p) => p.category === 'Road Levy');
      const total = items.reduce((s, p) => s + p.amount, 0);
      return {
        title: 'Road Levy Collection Report',
        sheetName: 'Road Levy',
        totalLabel: 'Road Levy Total',
        totalValue: total,
        headers: ['Receipt No', 'Date', 'Resident', 'House No', 'Period', 'Method', 'Amount (NGN)'],
        rows: items.map((p) => [
          p.receiptNumber,
          p.paymentDate,
          p.residentName,
          p.houseNumber,
          p.paymentPeriod,
          p.paymentMethod,
          p.amount,
        ]),
        amountColumnIndex: 6,
      };
    }

    const owing = summaries.filter((s) => s.totalBalance > 0);
    const total = owing.reduce((s, r) => s + r.totalBalance, 0);
    return {
      title: `Outstanding Payments Report (${settings.activePeriod})`,
      sheetName: 'Outstanding Payments',
      totalLabel: 'Total Outstanding',
      totalValue: total,
      headers: [
        'Resident Name',
        'House No',
        'Phone',
        'Security Owing (NGN)',
        'Development Owing (NGN)',
        'Road Levy Owing (NGN)',
        'Total Owing (NGN)',
        'Status',
      ],
      rows: owing.map((s) => [
        s.resident.fullName,
        s.resident.houseNumber,
        s.resident.phone,
        s.securityBalance,
        s.developmentBalance,
        s.roadLevyBalance,
        s.totalBalance,
        s.status,
      ]),
      amountColumnIndex: 6,
    };
  }, [reportType, payments, summaries, settings.activePeriod, selectedDay, selectedMonth, selectedYear]);

  const handleExportCsv = () => {
    const slug = reportType + '_' + getTodayISODate();
    exportToCsv(`estate_report_${slug}.csv`, reportData.headers, reportData.rows);
  };

  const handleExportExcel = () => {
    const slug = reportType + '_' + getTodayISODate();
    exportToExcel(
      `estate_report_${slug}.xls`,
      reportData.sheetName,
      reportData.headers,
      reportData.rows
    );
  };

  const reportTabs: Array<{ id: ReportKind; label: string }> = [
    { id: 'daily', label: 'Daily Collections' },
    { id: 'monthly', label: 'Monthly Collections' },
    { id: 'annual', label: 'Annual Collections' },
    { id: 'security', label: 'Security Dues' },
    { id: 'development', label: 'Development Fee' },
    { id: 'road', label: 'Road Levy' },
    { id: 'outstanding', label: 'Outstanding Payments' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">Financial Reports</h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Generate collection summaries and export directly to Excel or CSV.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-neutral-100 rounded-lg">
        {reportTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setReportType(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              reportType === tab.id
                ? 'bg-[#0F3D2E] text-white'
                : 'text-neutral-700 hover:text-neutral-950'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Filter & Total Bar */}
      <div className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-neutral-900">{reportData.title}</h2>
          <p className="text-xs text-neutral-500">{reportData.rows.length} records in report</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {reportType === 'daily' && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-neutral-600">Date:</label>
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num border border-neutral-300 rounded-lg"
              />
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay('')}
                  className="text-xs text-[#0F3D2E] hover:underline cursor-pointer"
                >
                  Show All
                </button>
              )}
            </div>
          )}

          {reportType === 'monthly' && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-neutral-600">Month:</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num border border-neutral-300 rounded-lg"
              />
              {selectedMonth && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth('')}
                  className="text-xs text-[#0F3D2E] hover:underline cursor-pointer"
                >
                  Show All
                </button>
              )}
            </div>
          )}

          {reportType === 'annual' && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-neutral-600">Year:</label>
              <input
                type="number"
                min="2020"
                max="2099"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-24 px-3 py-1.5 text-xs font-mono-num border border-neutral-300 rounded-lg"
              />
              {selectedYear && (
                <button
                  type="button"
                  onClick={() => setSelectedYear('')}
                  className="text-xs text-[#0F3D2E] hover:underline cursor-pointer"
                >
                  Show All
                </button>
              )}
            </div>
          )}

          <div className="text-right">
            <p className="text-xs text-neutral-500">{reportData.totalLabel}</p>
            <p className="text-xl font-bold text-[#0F3D2E] font-mono-num">
              {formatNaira(reportData.totalValue)}
            </p>
          </div>
        </div>
      </div>

      {/* Report Table */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                {reportData.headers.map((header) => (
                  <th
                    key={header}
                    className={`py-3 px-4 whitespace-nowrap ${
                      header.includes('NGN') ? 'text-right' : ''
                    }`}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-sm">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="py-8 text-center text-sm text-neutral-500"
                  >
                    No entries found for this report filter.
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-neutral-50/70">
                    {row.map((cell, cellIdx) => {
                      const isCurrencyCol =
                        reportData.headers[cellIdx]?.includes('NGN') &&
                        typeof cell === 'number';
                      return (
                        <td
                          key={cellIdx}
                          className={`py-3 px-4 whitespace-nowrap ${
                            isCurrencyCol
                              ? 'text-right font-mono-num font-semibold text-neutral-900'
                              : 'text-neutral-700'
                          }`}
                        >
                          {isCurrencyCol ? formatNaira(cell) : cell}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
