import { FIELD_LIMITS } from './formatters';
import type { TransferReceipt } from '../types/estate';

export interface PreparedTransferReceipt {
  fileName: string;
  mimeType: TransferReceipt['mimeType'];
  dataUrl: string;
  sizeKB: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file. Please try a JPG or PNG screenshot.'));
    img.src = src;
  });
}

function estimateBase64KB(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((b64Len * 3) / 4 / 1024));
}

export async function prepareTransferReceiptFile(
  file: File
): Promise<PreparedTransferReceipt> {
  const cleanName = (file.name || 'transfer-receipt')
    .trim()
    .slice(0, FIELD_LIMITS.transferReceiptFileNameMax);

  const isPdf =
    file.type === 'application/pdf' || cleanName.toLowerCase().endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|bmp)$/i.test(cleanName);

  if (!isPdf && !isImage) {
    throw new Error(
      'Unsupported file format. Please upload a PNG, JPG, WEBP screenshot or a PDF receipt.'
    );
  }

  if (isPdf) {
    const dataUrl = await readFileAsDataUrl(file);
    if (dataUrl.length > FIELD_LIMITS.transferReceiptDataUrlMax) {
      throw new Error(
        'This PDF file is too large (over 180 KB). Please take a screenshot or photo of your transfer receipt and upload the image instead.'
      );
    }
    return {
      fileName: cleanName,
      mimeType: 'application/pdf',
      dataUrl,
      sizeKB: estimateBase64KB(dataUrl),
    };
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (
    (file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/webp') &&
    rawDataUrl.length <= 160000
  ) {
    return {
      fileName: cleanName,
      mimeType: file.type as TransferReceipt['mimeType'],
      dataUrl: rawDataUrl,
      sizeKB: estimateBase64KB(rawDataUrl),
    };
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = 1200;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const targetWidth = Math.max(1, Math.round((img.width || 800) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || 600) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const qualities = [0.82, 0.7, 0.56, 0.42];
  let bestUrl = '';
  for (const q of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', q);
    bestUrl = candidate;
    if (candidate.length <= FIELD_LIMITS.transferReceiptDataUrlMax) {
      break;
    }
  }

  if (!bestUrl || bestUrl.length > FIELD_LIMITS.transferReceiptDataUrlMax) {
    throw new Error(
      'Unable to compress this receipt image small enough. Please crop the transfer receipt and try again.'
    );
  }

  return {
    fileName: cleanName.replace(/\.[^.]+$/, '') + '.jpg',
    mimeType: 'image/jpeg',
    dataUrl: bestUrl,
    sizeKB: estimateBase64KB(bestUrl),
  };
}
