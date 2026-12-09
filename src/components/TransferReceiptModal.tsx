import { useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { TransferReceipt } from '../types/estate';
import { fetchTransferReceipt } from '../lib/estateService';
import { formatNaira } from '../lib/formatters';

export interface TransferReceiptTarget {
  receiptId: string;
  fileName?: string;
  residentName: string;
  houseNumber?: string;
  amount?: number;
  category?: string;
  paymentPeriod?: string;
  paymentDate?: string;
}

interface TransferReceiptModalProps {
  target: TransferReceiptTarget | null;
  onClose: () => void;
}

export function TransferReceiptModal({ target, onClose }: TransferReceiptModalProps) {
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<TransferReceipt | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setReceipt(null);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setReceipt(null);
    setErrorMsg(null);

    fetchTransferReceipt(target.receiptId)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setErrorMsg('Uploaded transfer receipt file could not be found.');
        } else {
          setReceipt(res);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load transfer receipt.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Uploaded Transfer Receipt Preview"
    >
      <div className="bg-white border border-neutral-200 rounded-xl max-w-2xl w-full overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-neutral-900 truncate">
              Uploaded Transfer Receipt
            </h2>
            <p className="text-xs text-neutral-500 truncate mt-0.5">
              {target.residentName}
              {target.houseNumber ? ` · ${target.houseNumber}` : ''}
              {target.amount ? ` · ${formatNaira(target.amount)}` : ''}
              {target.category ? ` (${target.category})` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transfer receipt preview"
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {loading ? (
            <div className="py-14 text-center space-y-3">
              <div className="w-8 h-8 mx-auto border-2 border-[#0F3D2E] border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-neutral-500">Loading uploaded transfer receipt...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          ) : receipt ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-lg px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-[#0F3D2E] shrink-0" />
                  <span className="font-medium text-neutral-900 truncate">
                    {receipt.fileName}
                  </span>
                </div>
                {target.paymentPeriod && (
                  <span className="text-neutral-500 truncate">{target.paymentPeriod}</span>
                )}
              </div>

              {receipt.mimeType === 'application/pdf' ? (
                <div className="border border-neutral-200 rounded-lg overflow-hidden bg-neutral-100">
                  <iframe
                    src={receipt.dataUrl}
                    title={receipt.fileName}
                    className="w-full h-[420px]"
                  />
                </div>
              ) : (
                <div className="border border-neutral-200 rounded-lg overflow-hidden bg-neutral-50 flex items-center justify-center max-h-[65vh]">
                  <img
                    src={receipt.dataUrl}
                    alt={`Transfer receipt from ${target.residentName}`}
                    className="max-w-full max-h-[62vh] object-contain"
                  />
                </div>
              )}
            </>
          ) : null}

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-neutral-100">
            {receipt ? (
              <a
                href={receipt.dataUrl}
                download={receipt.fileName}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3D2E] hover:bg-[#14532D] rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download Receipt File
              </a>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
