// Bekleyen işlerin renkleri, yazıları ve sıradaki adımı (Takip ekranı ve kişi raporu).
import { placeOf } from './followUp';
import type { Urgency, WaitingStatus } from './followUp';
import type { Land } from './types';

export const TONES: Record<Urgency, { dot: string; bar: string; track: string; badge: string; avatar: string; text: string }> = {
  late: { dot: 'bg-red-600', bar: 'bg-red-600', track: 'bg-red-100', badge: 'bg-red-100 text-red-700', avatar: 'bg-red-100 text-red-800', text: 'text-red-700' },
  soon: { dot: 'bg-amber-500', bar: 'bg-amber-500', track: 'bg-amber-100', badge: 'bg-amber-100 text-amber-800', avatar: 'bg-amber-100 text-amber-800', text: 'text-amber-700' },
  ok: { dot: 'bg-emerald-600', bar: 'bg-emerald-600', track: 'bg-slate-200', badge: 'bg-emerald-100 text-emerald-800', avatar: 'bg-blue-100 text-blue-800', text: 'text-slate-600' },
};

export const customerOf = (land: Land) => land.customer_name || 'Müşteri belirtilmedi';
export const dayText = (days: number) => (days === 0 ? 'Bugün' : `${days}. gün`);
export const leftText = (left: number) => (left > 0 ? `${left} gün kaldı` : left === 0 ? 'son gün' : `${-left} gün gecikti`);

export const STEPS: Record<WaitingStatus, { button: string; message: (land: Land) => string }> = {
  REZERV: {
    button: 'Kapora al',
    message: land => `Merhaba ${land.customer_name}, Engin Arsa'dan yazıyorum. ${placeOf(land)} için yaptığınız rezervasyon hakkında bilgi almak istedim.`,
  },
  KAPORA_ALINDI: {
    button: 'Tapuya çevir',
    message: land => `Merhaba ${land.customer_name}, Engin Arsa'dan yazıyorum. ${placeOf(land)} için tapu işlemlerinizi planlamak istiyoruz. Size uygun bir zaman var mı?`,
  },
};
