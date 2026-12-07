import { jsPDF } from 'jspdf';
import type { EstateSettings, PaymentRecord } from '../types/estate';
import { formatDateDisplay, formatNairaAscii } from './formatters';

export function downloadReceiptPdf(payment: PaymentRecord, settings: EstateSettings): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;

  // Top dark green header banner
  doc.setFillColor(15, 61, 46); // #0F3D2E
  doc.rect(0, 0, pageWidth, 42, 'F');

  // Gold accent strip
  doc.setFillColor(180, 138, 62); // #B48A3E
  doc.rect(0, 42, pageWidth, 2, 'F');

  // Estate Name & Subtitle
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.estateName.toUpperCase(), margin, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(220, 232, 226);
  if (settings.estateAddress) {
    doc.text(settings.estateAddress, margin, 26);
  }
  doc.text('OFFICIAL ESTATE PAYMENT RECEIPT', margin, 34);

  // Receipt Number & Date on right of header
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(payment.receiptNumber, pageWidth - margin, 20, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(220, 232, 226);
  doc.text(`Date: ${formatDateDisplay(payment.paymentDate)}`, pageWidth - margin, 27, {
    align: 'right',
  });

  // Amount Highlight Box
  let y = 58;
  doc.setFillColor(246, 249, 247);
  doc.setDrawColor(214, 226, 220);
  doc.roundedRect(margin, y, contentWidth, 28, 2, 2, 'FD');

  doc.setTextColor(90, 107, 99);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('AMOUNT PAID', margin + 8, y + 10);

  doc.setTextColor(15, 61, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(formatNairaAscii(payment.amount), margin + 8, y + 21);

  doc.setTextColor(15, 61, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(payment.category, pageWidth - margin - 8, y + 16, { align: 'right' });

  // Details Table
  y = 98;
  doc.setTextColor(23, 23, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Payment Details', margin, y);
  y += 4;
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, y, pageWidth - margin, y);
  y += 10;

  const rows: Array<[string, string]> = [
    ['Receipt Number', payment.receiptNumber],
    ['Resident Name', payment.residentName],
    ['House Number', payment.houseNumber],
    ['Block / Street', payment.blockStreet],
    ['Payment Category', payment.category],
    ['Payment Period', payment.paymentPeriod],
    ['Payment Date', formatDateDisplay(payment.paymentDate)],
    ['Payment Method', payment.paymentMethod],
    ['Transaction Reference', payment.transactionRef || 'N/A'],
    ['Recorded By', payment.recordedByEmail],
    ['Remarks', payment.remarks || 'None'],
  ];

  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(107, 114, 128);
    doc.text(label, margin, y);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 23, 23);
    const wrapped = doc.splitTextToSize(value, contentWidth - 62);
    doc.text(wrapped, margin + 62, y);

    y += Math.max(9, wrapped.length * 5.5 + 3);
    doc.setDrawColor(243, 244, 246);
    doc.line(margin, y - 3, pageWidth - margin, y - 3);
  }

  // Footer verification block
  y += 12;
  doc.setDrawColor(180, 138, 62);
  doc.line(margin, y, margin + 55, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(107, 114, 128);
  doc.text('Authorized Estate Management Signature', margin, y + 5);

  doc.text(
    `Generated electronically for ${settings.estateName}. Retain this receipt for your records.`,
    margin,
    276
  );

  doc.save(`${payment.receiptNumber}_${payment.residentName.replace(/\s+/g, '_')}.pdf`);
}
