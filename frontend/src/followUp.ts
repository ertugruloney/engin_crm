// Takip ekranı ile menüdeki sayının ortak hesapları: hangi rezerv ve kapora ne kadar bekliyor?
import { parcelLabel } from './types';
import type { Land, LandStatus } from './types';

// Rezervden sonra kapora, kaporadan sonra tapu için tanınan gün sayısı; aşılınca iş "gecikti" sayılır.
export const DAY_LIMITS = { REZERV: 7, KAPORA_ALINDI: 30 } as const;
export type WaitingStatus = keyof typeof DAY_LIMITS;
// Süresinin dolmasına bundan az gün kalanlar "yakında gecikecek" sayılır.
const SOON_LIMITS: Record<WaitingStatus, number> = { REZERV: 3, KAPORA_ALINDI: 7 };

export type Urgency = 'late' | 'soon' | 'ok';

export interface WaitingItem {
  land: Land;
  since: Date;
  days: number;
  // Süreye kalan gün; eksi ise gecikilen gün.
  left: number;
  urgency: Urgency;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
// Yaz/kış saati geçişlerinde de tam gün çıksın diye yuvarlanır.
export const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);
export const parseLocalDate = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
};
export const placeOf = (land: Land) => `${land.il} / ${land.ilce} · ${parcelLabel(land)}`;

export const lastTransition = (land: Land, status: LandStatus) => {
  const entry = land.status_history.filter(item => item.status === status).at(-1);
  return entry ? new Date(entry.transitioned_at) : null;
};

/** Verilen aşamada bekleyen arsalar, en uzun bekleyen en üstte. */
export const waitingItems = (lands: Land[], status: WaitingStatus, today: Date): WaitingItem[] =>
  lands
    .filter(land => land.status === status)
    .flatMap(land => {
      const since = lastTransition(land, status) ?? (land.reservation_date ? parseLocalDate(land.reservation_date) : null);
      if (!since) return [];
      const days = daysBetween(since, today);
      const left = DAY_LIMITS[status] - days;
      const urgency: Urgency = left < 0 ? 'late' : left < SOON_LIMITS[status] ? 'soon' : 'ok';
      return [{ land, since, days, left, urgency }];
    })
    .sort((a, b) => a.since.getTime() - b.since.getTime());

export const countLate = (lands: Land[], today: Date) =>
  [...waitingItems(lands, 'REZERV', today), ...waitingItems(lands, 'KAPORA_ALINDI', today)]
    .filter(item => item.urgency === 'late').length;

export interface Movement {
  key: string;
  land: Land;
  status: Exclude<LandStatus, 'BOS'>;
  at: Date;
}

/** Süreci devam eden ya da satılan arsaların son hareketi (arsa başına bir tane), en yenisi en üstte. */
export const recentMovements = (lands: Land[], limit: number): Movement[] =>
  lands
    .flatMap(land => {
      const at = land.status === 'BOS' ? null : lastTransition(land, land.status);
      return at && land.status !== 'BOS' ? [{ key: String(land.id), land, status: land.status, at }] : [];
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
