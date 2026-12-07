import { Download, Printer, X } from 'lucide-react';
import type { EstateSettings, PaymentRecord } from '../types/estate';
import { formatDateDisplay, formatNaira } from '../lib/formatters';
import { downloadReceiptPdf } from '../lib/pdfReceipt';

interface ReceiptModalProps {
  payment: PaymentRecord | null;
  settings: EstateSettings;
  onClose: () => void;
}

export function ReceiptModal({ payment, settings, onClose }: ReceiptModalProps) {
  if (!payment) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="bg-white border border-neutral-200 rounded-xl max-w-xl w-full overflow-hidden my-auto">
        {/* Modal Action Bar (hidden during print) */}
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-neutral-200 bg-neutral-50">
          <div>
            <h2 id="receipt-modal-title" className="text-base font-semibold text-neutral-900">
              Payment Receipt
            </h2>
            <p className="text-xs text-neutral-500 font-mono-num">{payment.receiptNumber}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadReceiptPdf(payment, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-2 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/60 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div id="printable-receipt" className="bg-white">
          <div className="bg-[#0F3D2E] text-white px-6 py-5 border-b-2 border-[#B48A3E]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-lg font-display font-bold tracking-tight">
                  {settings.estateName}
                </p>
                {settings.estateAddress && (
                  <p className="text-xs text-emerald-100/80 mt-0.5">{settings.estateAddress}</p>
                )}
                <p className="text-xs text-[#E5C158] font-medium mt-2">
                  Official Payment Receipt
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-mono-num font-semibold text-white">
                  {payment.receiptNumber}
                </p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  {formatDateDisplay(payment.paymentDate)}
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Highlighted Amount Box */}
            <div className="flex items-center justify-between gap-4 p-4 bg-[#F6F9F7] border border-neutral-200 rounded-lg">
              <div>
                <p className="text-xs text-neutral-500 font-medium">Amount Paid</p>
                <p className="text-2xl font-bold text-[#0F3D2E] font-mono-num mt-0.5">
                  {formatNaira(payment.amount)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-neutral-500 font-medium">Category</p>
                <p className="text-sm font-semibold text-neutral-900 mt-0.5">
                  {payment.category}
                </p>
              </div>
            </div>

            {/* Key-Value Table */}
            <dl className="divide-y divide-neutral-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Resident Name</dt>
                <dd className="font-medium text-neutral-900 text-right">{payment.residentName}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">House Number</dt>
                <dd className="font-medium text-neutral-900 text-right">
                  {payment.houseNumber} · {payment.blockStreet}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Payment Period</dt>
                <dd className="font-medium text-neutral-900 text-right">{payment.paymentPeriod}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Payment Date</dt>
                <dd className="font-mono-num font-medium text-neutral-900 text-right">
                  {formatDateDisplay(payment.paymentDate)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Payment Method</dt>
                <dd className="font-medium text-neutral-900 text-right">{payment.paymentMethod}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Transaction Reference</dt>
                <dd className="font-mono-num text-neutral-900 text-right">
                  {payment.transactionRef || 'N/A'}
                </dd>
              </div>
              {payment.remarks && (
                <div className="py-2.5 flex items-start justify-between gap-4">
                  <dt className="text-neutral-500 shrink-0">Remarks</dt>
                  <dd className="text-neutral-800 text-right">{payment.remarks}</dd>
                </div>
              )}
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-neutral-500">Recorded By</dt>
                <dd className="text-xs text-neutral-600 text-right">{payment.recordedByEmail}</dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-neutral-200 flex items-center justify-between text-xs text-neutral-500">
              <span>Retain this receipt as proof of estate dues settlement.</span>
              <span className="font-medium text-[#0F3D2E]">Verified Entry</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
