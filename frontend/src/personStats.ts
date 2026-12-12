// Kişilere Göre Satışlar raporunun hesapları: kim ne sattı, rezervlerini satışa çevirdi mi, hangi işleri bekliyor?
import type { SalesLeaderboardRow } from './api';
import { daysBetween, waitingItems } from './followUp';
import type { WaitingItem } from './followUp';
import { displayName } from './reportFormat';
import type { Land } from './types';

export interface PersonStats {
  username: string;
  label: string;
  // Seçili dönemde en az bir rezerv, kapora ya da satışı var mı?
  active: boolean;
  reservations: number;
  deposits: number;
  sales: number;
  amount: number;
  // Önceki eşdeğer dönemin cirosu; karşılaştırılacak dönem yoksa null.
  previousAmount: number | null;
  // Verim: dönemde rezerve ettiği arsaların bugüne kadar geldiği yer.
  // reservedLands = convertedLands (satıldı) + openLands (süreci devam ediyor) + lostLands (boşa çıktı).
  reservedLands: number;
  // Kaporası alınanlar (satılanlar ve kaporadan sonra vazgeçilenler dahil).
  depositedLands: number;
  convertedLands: number;
  openLands: number;
  lostLands: number;
  // Dönemdeki her satışın rezervden tapuya kaç gün sürdüğü.
  saleDays: number[];
  // Bugün bekleyen işleri (dönemden bağımsız).
  waitingReservations: WaitingItem[];
  waitingDeposits: WaitingItem[];
  late: number;
  lands: SalesLeaderboardRow['lands'];
  cities: { name: string; lands: number; sales: number }[];
}

export type Efficiency = Pick<PersonStats, 'reservedLands' | 'depositedLands' | 'convertedLands' | 'openLands' | 'lostLands'>;

const percentOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
export const reservationToDeposit = (item: Efficiency) => percentOf(item.depositedLands, item.reservedLands);
export const depositToSale = (item: Efficiency) => percentOf(item.convertedLands, item.depositedLands);
/** Rezervden satışa dönüş: satışçının toplam verimi. */
export const conversionOf = (item: Efficiency) => percentOf(item.convertedLands, item.reservedLands);
export const sumEfficiency = (people: Efficiency[]): Efficiency => {
  const sum = (key: keyof Efficiency) => people.reduce((total, person) => total + person[key], 0);
  return {
    reservedLands: sum('reservedLands'),
    depositedLands: sum('depositedLands'),
    convertedLands: sum('convertedLands'),
    openLands: sum('openLands'),
    lostLands: sum('lostLands'),
  };
};
export const averageDays = (days: number[]) =>
  days.length > 0 ? Math.round(days.reduce((sum, value) => sum + value, 0) / days.length) : null;
export const waitingCount = (person: PersonStats) => person.waitingReservations.length + person.waitingDeposits.length;

// Bu rezervden sonra, arsa yeniden rezerve edilmeden önce kapora alınmış mı? (Arsa sonradan boşa çıksa da sayılır.)
// İşlem kaydı ile durum geçmişi aynı anda yazılmadığı için birkaç saniyelik pay bırakılır.
const hasDepositAfter = (land: Land, reservedAt: string) => {
  const start = new Date(reservedAt).getTime();
  const later = land.status_history
    .map(entry => ({ status: entry.status, at: new Date(entry.transitioned_at).getTime() }))
    .filter(entry => entry.at > start + 5_000 || (entry.status === 'KAPORA_ALINDI' && entry.at >= start));
  const nextReservation = later.find(entry => entry.status === 'REZERV')?.at ?? Infinity;
  return later.some(entry => entry.status === 'KAPORA_ALINDI' && entry.at < nextReservation);
};

export const buildPeople = ({
  periodRows,
  allTimeRows,
  usernames,
  lands,
  inRange,
  inPreviousRange,
}: {
  periodRows: SalesLeaderboardRow[];
  allTimeRows: SalesLeaderboardRow[];
  // Dönemde işlemi olmasa da listelenecek kullanıcılar.
  usernames: string[];
  lands: Land[];
  inRange: (date: Date) => boolean;
  inPreviousRange: ((date: Date) => boolean) | null;
}): PersonStats[] => {
  const today = new Date();
  const landById = new Map(lands.map(land => [land.id, land]));
  // Bekleyen iş, arsayı en son rezerve eden kişinindir.
  const holders = new Map<number, { username: string; at: string }>();
  for (const row of allTimeRows) {
    for (const item of row.lands) {
      const at = item.reserved_at ?? '';
      const known = holders.get(item.land_id);
      if (!known || at > known.at) holders.set(item.land_id, { username: row.username, at });
    }
  }
  const reservations = waitingItems(lands, 'REZERV', today);
  const deposits = waitingItems(lands, 'KAPORA_ALINDI', today);
  const heldBy = (username: string) => (item: WaitingItem) => holders.get(item.land.id)?.username === username;

  const names = new Set([
    ...periodRows.map(row => row.username),
    ...[...holders.values()].map(holder => holder.username),
    ...usernames,
  ]);
  return [...names]
    .map(username => {
      const row = periodRows.find(item => item.username === username);
      const soldEver = (allTimeRows.find(item => item.username === username)?.lands ?? []).filter(item => item.sold_at);
      const reserved = (row?.lands ?? []).flatMap(item => {
        const land = landById.get(item.land_id);
        if (!item.reserved_at || !land) return [];
        const held = holders.get(land.id)?.username === username;
        const sold = held && land.status === 'TAPU';
        return [{ sold, open: held && !sold && land.status !== 'BOS', deposited: sold || hasDepositAfter(land, item.reserved_at) }];
      });
      const convertedLands = reserved.filter(item => item.sold).length;
      const openLands = reserved.filter(item => item.open).length;
      const cities = new Map<string, { name: string; lands: number; sales: number }>();
      for (const item of row?.lands ?? []) {
        const name = landById.get(item.land_id)?.il;
        if (!name) continue;
        const city = cities.get(name) ?? { name, lands: 0, sales: 0 };
        city.lands += 1;
        if (item.sold_at) city.sales += 1;
        cities.set(name, city);
      }
      const waitingReservations = reservations.filter(heldBy(username));
      const waitingDeposits = deposits.filter(heldBy(username));
      return {
        username,
        label: displayName(username),
        active: row !== undefined,
        reservations: row?.reservations ?? 0,
        deposits: row?.deposits ?? 0,
        sales: row?.sales ?? 0,
        amount: Number(row?.amount ?? 0),
        previousAmount: inPreviousRange && soldEver
          .filter(item => item.sold_at && inPreviousRange(new Date(item.sold_at)))
          .reduce((sum, item) => sum + Number(landById.get(item.land_id)?.sale_price ?? 0), 0),
        reservedLands: reserved.length,
        depositedLands: reserved.filter(item => item.deposited).length,
        convertedLands,
        openLands,
        lostLands: reserved.length - convertedLands - openLands,
        saleDays: soldEver.flatMap(item =>
          item.sold_at && item.reserved_at && inRange(new Date(item.sold_at))
            ? [Math.max(0, daysBetween(new Date(item.reserved_at), new Date(item.sold_at)))]
            : []),
        waitingReservations,
        waitingDeposits,
        late: [...waitingReservations, ...waitingDeposits].filter(item => item.urgency === 'late').length,
        lands: row?.lands ?? [],
        cities: [...cities.values()].sort((a, b) => b.lands - a.lands || b.sales - a.sales || a.name.localeCompare(b.name, 'tr')),
      };
    })
    .sort((a, b) =>
      b.amount - a.amount || b.sales - a.sales || b.deposits - a.deposits || b.reservations - a.reservations
      || a.label.localeCompare(b.label, 'tr'));
};
