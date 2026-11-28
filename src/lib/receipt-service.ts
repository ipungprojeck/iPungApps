import { db } from '@/db';
import { FinanceError } from '@/lib/finance-errors';
import type { ReceiptRecord } from '@/types';

export interface CompressedReceipt {
  blob: Blob;
  name: string;
  type: string;
  size: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Receipt compression failed'))),
      'image/jpeg',
      quality,
    );
  });
}

export async function compressReceipt(file: File): Promise<CompressedReceipt> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Unsupported receipt type');
  }
  if (file.size > 15 * 1024 * 1024) throw new Error('Receipt is too large');
  const bitmap = await createImageBitmap(file);
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Receipt compression failed');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await canvasToBlob(canvas, 0.78);
  return {
    blob,
    name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
    type: blob.type,
    size: blob.size,
  };
}

export async function saveReceipt(userId: string, file: File): Promise<ReceiptRecord> {
  const compressed = await compressReceipt(file);
  const timestamp = new Date().toISOString();
  const receipt: ReceiptRecord = {
    id: crypto.randomUUID(),
    userId,
    ...compressed,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.receipts.add(receipt);
  return receipt;
}

export async function getReceipt(userId: string, receiptId: string): Promise<ReceiptRecord> {
  const receipt = await db.receipts.get(receiptId);
  if (!receipt || receipt.userId !== userId) throw new FinanceError('RECEIPT_NOT_FOUND');
  return receipt;
}
