import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Download, Home } from 'lucide-react';
import * as xlsx from 'xlsx';
import { getLands, getSalesLeaderboard, getViewerUsers } from '../api';
import { averageDays, buildPeople, conversionOf, depositToSale, reservationToDeposit, waitingCount } from '../personStats';
import { REGIONS, UNKNOWN_REGION, getRegionLabel } from '../regions';
import { parcelLabel } from '../types';
import type { Land, LandStatus, OwnershipType } from '../types';
import { PeopleOverview, PersonDetail } from './PersonReport';
import { OwnershipShare, PillGroup, PlaceOverview, PortfolioNow, RevenueHero, SalesFunnel } from './RegionReport';
import type { MonthBar, PlaceRow, StatusCounts, Trend } from './RegionReport';

// Raporlar, teknik bilgisi olmayan bir yöneticinin de bir bakışta anlayacağı şekilde sade tutulur:
// az sayı, büyük yazı, günlük dil; ayrıntıya kutulara ve satırlara tıklayarak inilir.

// Hangi raporun açık olduğu adresten gelir: /reports/region veya /reports/person.
export type ReportTab = 'region' | 'personnel';
type Preset = 'month' | 'quarter' | 'year' | 'all' | 'custom';
type DateRange = { from: string | null; to: string | null };
type StatusFilter = LandStatus | 'all';
type OwnershipFilter = OwnershipType | 'all';

// Tapu tipi seçimi; adreste ?tip=mustakil / ?tip=hisseli olarak tutulur.
const OWNERSHIP_OPTIONS: { value: OwnershipFilter; label: string; param: string | null }[] = [
  { value: 'all', label: 'Hepsi', param: null },
  { value: 'MUSTAKIL', label: 'Müstakil', param: 'mustakil' },
  { value: 'HISSELI', label: 'Hisseli', param: 'hisseli' },
];
const ownershipOf = (land: Land): OwnershipType => land.ownership_type ?? 'MUSTAKIL';

const EMPTY_LANDS: Land[] = [];
const REGION_ORDER = [...REGIONS.map(region => region.label), UNKNOWN_REGION];

const PRESETS: { value: Exclude<Preset, 'custom'>; label: string }[] = [
  { value: 'month', label: 'Bu ay' },
  { value: 'quarter', label: 'Son 3 ay' },
  { value: 'year', label: 'Bu yıl' },
  { value: 'all', label: 'Tüm zamanlar' },
];

// Durumların günlük dildeki karşılıkları.
const STATUS_INFO: Record<LandStatus, { label: string; chip: string; dot: string }> = {
  TAPU: { label: 'Satıldı', chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  KAPORA_ALINDI: { label: 'Kapora alındı', chip: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500' },
  REZERV: { label: 'Rezerve', chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  BOS: { label: 'Boşta', chip: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
};
const STATUS_ORDER: LandStatus[] = ['TAPU', 'KAPORA_ALINDI', 'REZERV', 'BOS'];

const CARD = 'rounded-2xl bg-white shadow-[0_4px_24px_rgba(15,35,95,0.06)] ring-1 ring-slate-100';

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

const toLocalISODate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const parseLocalDate = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const getPresetRange = (preset: Exclude<Preset, 'custom'>, today: Date): DateRange => {
  if (preset === 'all') return { from: null, to: null };
  const to = toLocalISODate(today);
  if (preset === 'month') return { from: toLocalISODate(new Date(today.getFullYear(), today.getMonth(), 1)), to };
  if (preset === 'year') return { from: toLocalISODate(new Date(today.getFullYear(), 0, 1)), to };
  const start = new Date(today);
  start.setDate(start.getDate() - 89);
  return { from: toLocalISODate(start), to };
};

// Karşılaştırma için önceki eşdeğer dönem: geçen yılın / geçen ayın aynı gününe kadar, diğerlerinde aynı uzunluktaki önceki günler.
const getPreviousRange = (preset: Preset, range: DateRange): { from: string; to: string; label: string; emptyLabel: string } | null => {
  if (!range.from || !range.to || range.from > range.to) return null;
  const from = parseLocalDate(range.from);
  const to = parseLocalDate(range.to);
  if (preset === 'year' || preset === 'month') {
    const monthsBack = preset === 'year' ? 12 : 1;
    const back = (date: Date) => {
      // Kısa aylarda gün taşmasın (31 Mart -> 28 Şubat).
      const lastDay = new Date(date.getFullYear(), date.getMonth() - monthsBack + 1, 0).getDate();
      return toLocalISODate(new Date(date.getFullYear(), date.getMonth() - monthsBack, Math.min(date.getDate(), lastDay)));
    };
    const name = preset === 'year' ? 'Geçen yıl' : 'Geçen ay';
    return { from: back(from), to: back(to), label: preset === 'year' ? 'geçen yıla' : 'geçen aya', emptyLabel: `${name} bu tarihe kadar` };
  }
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
  const shift = (date: Date) => toLocalISODate(new Date(date.getFullYear(), date.getMonth(), date.getDate() - days));
  return { from: shift(from), to: shift(to), label: 'önceki döneme', emptyLabel: 'Önceki dönemde' };
};

const monthKey = (date: Date) => toLocalISODate(date).slice(0, 7);

// Aylık ciro çubukları: "Bu yıl"da ocaktan aralığa, diğer dönemlerde dönemin bittiği aya kadarki 12 ay.
const getChartMonths = (preset: Preset, range: DateRange) => {
  const end = range.to ? parseLocalDate(range.to) : new Date();
  const start = preset === 'year' ? new Date(end.getFullYear(), 0, 1) : new Date(end.getFullYear(), end.getMonth() - 11, 1);
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth() + index, 1);
    return {
      key: monthKey(date),
      label: date.toLocaleDateString('tr-TR', { month: 'short' }),
      fullLabel: date.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }),
    };
  });
};

// Aylık çubuklar, önceki döneme göre değişim ve dönemin en iyi ayı.
const buildRevenue = (sales: { at: Date; amount: number }[], inRange: (date: Date) => boolean, preset: Preset, range: DateRange) => {
  const sumBetween = (from: string, to: string) =>
    sales.reduce((sum, sale) => {
      const iso = toLocalISODate(sale.at);
      return iso >= from && iso <= to ? sum + sale.amount : sum;
    }, 0);
  const byMonth = new Map<string, number>();
  const byMonthInRange = new Map<string, number>();
  for (const sale of sales) {
    const key = monthKey(sale.at);
    byMonth.set(key, (byMonth.get(key) ?? 0) + sale.amount);
    if (inRange(sale.at)) byMonthInRange.set(key, (byMonthInRange.get(key) ?? 0) + sale.amount);
  }
  const months: MonthBar[] = getChartMonths(preset, range).map(month => ({ ...month, amount: byMonth.get(month.key) ?? 0 }));
  const best = [...byMonthInRange.entries()].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1])[0];
  // Tek aylık dönemde "en iyi ay" bir şey anlatmaz.
  const spansMonths = !range.from || !range.to || range.from.slice(0, 7) !== range.to.slice(0, 7);
  const bestDate = best ? parseLocalDate(`${best[0]}-01`) : null;
  const sameYear = bestDate?.getFullYear() === new Date().getFullYear();
  const previous = getPreviousRange(preset, range);
  const before = previous ? sumBetween(previous.from, previous.to) : 0;
  const current = [...byMonthInRange.values()].reduce((sum, amount) => sum + amount, 0);
  const trend: Trend = !previous
    ? null
    : before > 0
      ? { percent: Math.round(((current - before) / before) * 100), label: previous.label }
      : { percent: null, label: previous.emptyLabel };
  return {
    months,
    trend,
    bestMonth: best && bestDate && spansMonths
      ? { key: best[0], label: bestDate.toLocaleDateString('tr-TR', sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' }) }
      : null,
  };
};

const countStatuses = (items: { land: Land }[]): StatusCounts => {
  const counts: StatusCounts = { TAPU: 0, KAPORA_ALINDI: 0, REZERV: 0, BOS: 0 };
  for (const item of items) counts[item.land.status] += 1;
  return counts;
};

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(amount);

// "₺45,2 milyon" gibi okunması kolay para yazımı.
const formatMoney = (amount: number) => {
  const format = (value: number) => value.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  if (amount >= 1_000_000_000) return `₺${format(amount / 1_000_000_000)} milyar`;
  if (amount >= 1_000_000) return `₺${format(amount / 1_000_000)} milyon`;
  if (amount >= 1_000) return `₺${format(amount / 1_000)} bin`;
  return `₺${format(amount)}`;
};

const formatDate = (value: string | Date | null) =>
  value ? new Date(value).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

type Metrics = {
  lands: number;
  available: number;
  reservations: number;
  deposits: number;
  sales: number;
  amount: number;
};
const emptyMetrics = (): Metrics => ({
  lands: 0, available: 0, reservations: 0, deposits: 0, sales: 0, amount: 0,
});

// Her arsanın rapora giren olayları: rezervasyonlar, son kapora ve (hâlâ tapuluysa) son tapu.
type LandEvents = {
  land: Land;
  region: string;
  reservations: Date[];
  deposit: Date | null;
  sale: { at: Date; amount: number } | null;
  lastActivity: Date | null;
};

const toLandEvents = (land: Land): LandEvents => {
  const at = (status: string) =>
    land.status_history.filter(entry => entry.status === status).map(entry => new Date(entry.transitioned_at));
  const titleDeeds = at('TAPU');
  const last = land.status_history.at(-1);
  return {
    land,
    region: getRegionLabel(land.il),
    reservations: at('REZERV'),
    deposit: at('KAPORA_ALINDI').at(-1) ?? null,
    sale:
      land.status === 'TAPU' && titleDeeds.length > 0
        ? { at: titleDeeds[titleDeeds.length - 1], amount: Number(land.sale_price ?? 0) }
        : null,
    lastActivity: last ? new Date(last.transitioned_at) : null,
  };
};

const addToMetrics = (target: Metrics, item: LandEvents, inRange: (date: Date) => boolean) => {
  target.lands += 1;
  if (item.land.status === 'BOS') target.available += 1;
  target.reservations += item.reservations.filter(inRange).length;
  if (item.deposit && inRange(item.deposit)) target.deposits += 1;
  if (item.sale && inRange(item.sale.at)) {
    target.sales += 1;
    target.amount += item.sale.amount;
  }
};

const exportToExcel = (sheets: { name: string; rows: Record<string, string | number>[] }[], fileName: string) => {
  const workbook = xlsx.utils.book_new();
  for (const sheet of sheets) {
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(sheet.rows), sheet.name);
  }
  xlsx.writeFile(workbook, fileName);
};

// ---------------------------------------------------------------------------
// Parçalar
// ---------------------------------------------------------------------------

function StatusChip({ status }: { status: LandStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium ${STATUS_INFO[status].chip}`}>
      {STATUS_INFO[status].label}
    </span>
  );
}

type LandRow = { land: Land; date: Date | string | null; amount: number };

// Arsa listesi: durum düğmeleriyle süzülür, satıra tıklanınca arsa açılır.
function LandList({
  title,
  rows,
  status,
  onStatusChange,
  onOpen,
}: {
  title: string;
  rows: LandRow[];
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  onOpen: (landId: number) => void;
}) {
  const counts = Object.fromEntries(STATUS_ORDER.map(item => [item, rows.filter(row => row.land.status === item).length])) as Record<LandStatus, number>;
  const visible = status === 'all' ? rows : rows.filter(row => row.land.status === status);
  const chips: { value: StatusFilter; label: string; count: number }[] = [
    { value: 'all', label: 'Hepsi', count: rows.length },
    ...STATUS_ORDER.map(item => ({ value: item, label: STATUS_INFO[item].label, count: counts[item] })),
  ];

  return (
    <section className={`${CARD} min-w-0 p-6`}>
      <h2 className="text-xl font-bold text-slate-800">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">Bir arsanın ayrıntısını görmek için üzerine tıklayın.</p>

      <div role="group" aria-label="Arsa durumu" className="mt-4 flex flex-wrap gap-2">
        {chips.map(chip => (
          <button
            key={chip.value}
            type="button"
            aria-pressed={status === chip.value}
            onClick={() => onStatusChange(chip.value)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              status === chip.value ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {chip.label} <span className="opacity-70">({chip.count})</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-slate-500">Burada gösterilecek arsa yok.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {visible.map(row => (
            <li key={row.land.id}>
              <button
                type="button"
                onClick={() => onOpen(row.land.id)}
                className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-4 text-left transition-colors hover:bg-blue-50/60"
              >
                <div className="min-w-[14rem] flex-1">
                  <p className="font-semibold text-slate-800">
                    {row.land.il} / {row.land.ilce}
                  </p>
                  <p className="text-sm text-slate-500">
                    {row.land.mahalle} · {parcelLabel(row.land)}
                  </p>
                </div>
                <StatusChip status={row.land.status} />
                <div className="w-40 text-sm">
                  <p className="text-slate-400">Müşteri</p>
                  <p className="truncate text-slate-700">{row.land.customer_name || '—'}</p>
                </div>
                <div className="w-36 text-sm">
                  <p className="text-slate-400">Tarih</p>
                  <p className="text-slate-700">{formatDate(row.date)}</p>
                </div>
                <div className="w-32 text-right">
                  <p className="text-sm text-slate-400">Fiyat</p>
                  <p className="font-semibold text-slate-800" title={row.amount ? formatCurrency(row.amount) : undefined}>
                    {row.amount ? formatMoney(row.amount) : '—'}
                  </p>
                </div>
                <ChevronRight size={20} className="shrink-0 text-slate-300" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Sayfa
// ---------------------------------------------------------------------------

export default function ReportsPage({ tab }: { tab: ReportTab }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Seçimler adreste tutulur; arsa detayından geri dönünce aynı görünüm açılır.
  const [params, setParams] = useSearchParams();
  const updateParams = (patch: Record<string, string | null>) =>
    setParams(
      current => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );

  const presetParam = params.get('donem');
  const preset: Preset = PRESETS.some(item => item.value === presetParam) || presetParam === 'custom' ? (presetParam as Preset) : 'year';
  const fromParam = params.get('baslangic');
  const toParam = params.get('bitis');
  const range = useMemo<DateRange>(
    () => (preset === 'custom' ? { from: fromParam, to: toParam } : getPresetRange(preset, new Date())),
    [preset, fromParam, toParam],
  );
  const statusParam = params.get('durum');
  const statusFilter: StatusFilter = STATUS_ORDER.includes(statusParam as LandStatus) ? (statusParam as LandStatus) : 'all';
  const regionFilter = params.get('bolge') ?? '';
  const cityFilter = params.get('il') ?? '';
  const districtFilter = params.get('ilce') ?? '';
  const personFilter = params.get('kisi') ?? '';
  const ownershipOption = OWNERSHIP_OPTIONS.find(item => item.param !== null && item.param === params.get('tip')) ?? OWNERSHIP_OPTIONS[0];
  const ownershipFilter = ownershipOption.value;

  // openNextStep: arsa kartı sıradaki adımın (kapora ya da tapu) formu açık gelir.
  const openLand = (landId: number, openNextStep = false) =>
    navigate(`/land/${landId}`, { state: { from: `${location.pathname}${location.search}`, openNextStep } });
  const setStatusFilter = (value: StatusFilter) => updateParams({ durum: value === 'all' ? null : value });

  const landsQuery = useQuery({ queryKey: ['lands'], queryFn: getLands });
  const leaderboardQuery = useQuery({
    queryKey: ['salesLeaderboard', 'reports', range],
    queryFn: () => getSalesLeaderboard({ dateFrom: range.from ?? undefined, dateTo: range.to ?? undefined }),
    enabled: tab === 'personnel',
  });
  // Tarihsiz tablo: önceki dönem karşılaştırması, satış süreleri ve bugün bekleyen işlerin sahibi için.
  const allTimeQuery = useQuery({
    queryKey: ['salesLeaderboard', 'reports', 'all-time'],
    queryFn: () => getSalesLeaderboard(),
    enabled: tab === 'personnel',
  });
  const usersQuery = useQuery({ queryKey: ['viewerUsers'], queryFn: getViewerUsers, enabled: tab === 'personnel' });

  const lands = landsQuery.data ?? EMPTY_LANDS;
  const events = useMemo(() => lands.map(toLandEvents), [lands]);
  const landById = useMemo(() => new Map(lands.map(land => [land.id, land])), [lands]);

  const inRange = useMemo(() => {
    return (date: Date) => {
      const iso = toLocalISODate(date);
      return (!range.from || iso >= range.from) && (!range.to || iso <= range.to);
    };
  }, [range]);

  // ---- Bölge raporu: Türkiye → bölge → il → ilçe ----
  const level: 'region' | 'il' | 'ilce' | 'land' = districtFilter ? 'land' : cityFilter ? 'ilce' : regionFilter ? 'il' : 'region';
  // Seçili yerdeki tüm arsalar (tapu tipinden bağımsız); müstakil/hisseli kartları bundan çıkar.
  const placeAllEvents = useMemo(
    () =>
      events.filter(
        item =>
          (!regionFilter || item.region === regionFilter) &&
          (!cityFilter || item.land.il === cityFilter) &&
          (!districtFilter || item.land.ilce === districtFilter),
      ),
    [events, regionFilter, cityFilter, districtFilter],
  );
  const placeEvents = useMemo(
    () => (ownershipFilter === 'all' ? placeAllEvents : placeAllEvents.filter(item => ownershipOf(item.land) === ownershipFilter)),
    [placeAllEvents, ownershipFilter],
  );
  const ownershipTotals = useMemo(() => {
    const result: Record<OwnershipType, Metrics> = { MUSTAKIL: emptyMetrics(), HISSELI: emptyMetrics() };
    for (const item of placeAllEvents) addToMetrics(result[ownershipOf(item.land)], item, inRange);
    return result;
  }, [placeAllEvents, inRange]);
  const placeTotals = useMemo(() => {
    const result = emptyMetrics();
    for (const item of placeEvents) addToMetrics(result, item, inRange);
    return result;
  }, [placeEvents, inRange]);
  const placeCards = useMemo(() => {
    if (level === 'land') return [];
    const keyOf = (item: LandEvents) =>
      (level === 'region' ? item.region : level === 'il' ? item.land.il : item.land.ilce) || 'Belirtilmemiş';
    const map = new Map<string, Metrics>();
    for (const item of placeEvents) {
      const key = keyOf(item);
      const metrics = map.get(key) ?? emptyMetrics();
      map.set(key, metrics);
      addToMetrics(metrics, item, inRange);
    }
    return [...map.entries()].sort(
      (a, b) =>
        b[1].amount - a[1].amount ||
        b[1].sales - a[1].sales ||
        (level === 'region' ? REGION_ORDER.indexOf(a[0]) - REGION_ORDER.indexOf(b[0]) : b[1].lands - a[1].lands),
    );
  }, [placeEvents, inRange, level]);
  // Tablo satırları: ciro seçili dönemin, durumlar bugünün. Türkiye görünümünde arsası olmayan bölgeler de listelenir.
  const placeRows = useMemo<PlaceRow[]>(() => {
    const keyOf = (item: LandEvents) =>
      (level === 'region' ? item.region : level === 'il' ? item.land.il : item.land.ilce) || 'Belirtilmemiş';
    const rows = placeCards.map(([name, metrics]) => ({
      name,
      amount: metrics.amount,
      total: metrics.lands,
      counts: countStatuses(placeEvents.filter(item => keyOf(item) === name)),
    }));
    const missing = level === 'region' ? REGIONS.filter(region => !rows.some(row => row.name === region.label)) : [];
    return [...rows, ...missing.map(region => ({ name: region.label, amount: 0, total: 0, counts: countStatuses([]) }))];
  }, [placeCards, placeEvents, level]);
  const revenue = useMemo(
    () => buildRevenue(placeEvents.flatMap(item => (item.sale ? [item.sale] : [])), inRange, preset, range),
    [placeEvents, inRange, preset, range],
  );
  const placeLandRows: LandRow[] = useMemo(
    () =>
      cityFilter
        ? [...placeEvents]
            .sort((a, b) => (b.lastActivity?.getTime() ?? 0) - (a.lastActivity?.getTime() ?? 0))
            .map(item => ({ land: item.land, date: item.lastActivity, amount: item.land.status === 'TAPU' ? Number(item.land.sale_price ?? 0) : 0 }))
        : [],
    [placeEvents, cityFilter],
  );

  // ---- Kişi raporu (tapu tipi seçimi burada yoktur) ----
  const people = useMemo(() => {
    if (!leaderboardQuery.data || !allTimeQuery.data) return [];
    const previous = getPreviousRange(preset, range);
    return buildPeople({
      periodRows: leaderboardQuery.data.results,
      allTimeRows: allTimeQuery.data.results,
      // Çağrı merkezi satış yapmadığı için listelenmez.
      usernames: (usersQuery.data ?? []).filter(user => user.role !== 'call_center').map(user => user.username),
      lands,
      inRange,
      inPreviousRange: previous && (date => {
        const iso = toLocalISODate(date);
        return iso >= previous.from && iso <= previous.to;
      }),
    });
  }, [leaderboardQuery.data, allTimeQuery.data, usersQuery.data, lands, inRange, preset, range]);
  const person = people.find(item => item.username === personFilter) ?? null;
  const personLandRows: LandRow[] = (person?.lands ?? []).flatMap(item => {
    const land = landById.get(item.land_id);
    if (!land) return [];
    return [{
      land,
      date: item.sold_at ?? item.deposit_at ?? item.reserved_at,
      amount: item.sold_at ? Number(land.sale_price ?? 0) : 0,
    }];
  });

  if (landsQuery.isLoading) return <div className="flex-1 py-12 text-center text-lg text-slate-500">Rapor hazırlanıyor...</div>;
  if (landsQuery.isError) {
    return <div role="alert" className="text-red-600">Veriler yüklenemedi: {landsQuery.error.message}</div>;
  }

  const periodText =
    preset === 'custom'
      ? `${range.from ? formatDate(parseLocalDate(range.from)) : 'Başlangıç'} – ${range.to ? formatDate(parseLocalDate(range.to)) : 'bugün'}`
      : PRESETS.find(item => item.value === preset)?.label ?? '';
  const fileSuffix = `${range.from ?? 'baslangic'}_${range.to ?? 'bugun'}`;

  const typeSuffix = ownershipOption.param ? `-${ownershipOption.param}` : '';

  // Bölge yolu: Türkiye › Marmara › İstanbul › Başakşehir
  const crumbs = [
    { label: 'Türkiye', onClick: () => updateParams({ bolge: null, il: null, ilce: null, durum: null }) },
    ...(regionFilter ? [{ label: regionFilter, onClick: () => updateParams({ il: null, ilce: null, durum: null }) }] : []),
    ...(cityFilter ? [{ label: cityFilter, onClick: () => updateParams({ ilce: null, durum: null }) }] : []),
    ...(districtFilter ? [{ label: districtFilter, onClick: () => undefined }] : []),
  ];
  const placeName = crumbs[crumbs.length - 1].label;
  const openPlace = (name: string) => {
    if (level === 'region') updateParams({ bolge: name });
    else if (level === 'il') updateParams({ il: name });
    else if (level === 'ilce') updateParams({ ilce: name });
  };
  const nextLevelName = level === 'region' ? 'Bölgeler' : level === 'il' ? 'İller' : 'İlçeler';

  const landRowsToExcel = (rows: LandRow[]) =>
    rows.map(row => ({
      İl: row.land.il,
      İlçe: row.land.ilce,
      Mahalle: row.land.mahalle,
      Ada: row.land.ada,
      Parsel: row.land.parsel,
      'Hisse No': row.land.hisse_no || '',
      Durum: STATUS_INFO[row.land.status].label,
      Müşteri: row.land.customer_name,
      Tarih: formatDate(row.date),
      'Fiyat (₺)': row.amount,
    }));

  const handleExport = () => {
    if (tab === 'region') {
      const sheets: { name: string; rows: Record<string, string | number>[] }[] = [];
      if (placeCards.length > 0) {
        sheets.push({
          name: nextLevelName,
          rows: placeCards.map(([name, metrics]) => ({
            Yer: name,
            'Satılan Arsa': metrics.sales,
            'Gelen Para (₺)': metrics.amount,
            'Kapora Alınan': metrics.deposits,
            'Rezerve Edilen': metrics.reservations,
            'Toplam Arsa': metrics.lands,
            'Boşta Olan': metrics.available,
          })),
        });
      }
      if (placeLandRows.length > 0) sheets.push({ name: 'Arsalar', rows: landRowsToExcel(placeLandRows) });
      // Hiç arsa yoksa Excel dosyası oluşturulamaz (sayfasız kitap yazılamaz).
      if (sheets.length === 0) return;
      exportToExcel(sheets, `rapor-${crumbs.map(crumb => crumb.label).join('-')}${typeSuffix}-${fileSuffix}.xlsx`);
    } else if (person) {
      exportToExcel([{ name: 'Arsalar', rows: landRowsToExcel(personLandRows) }], `rapor-${person.label}-${fileSuffix}.xlsx`);
    } else {
      exportToExcel(
        [
          {
            name: 'Kişiler',
            rows: people.map((row, index) => ({
              Sıra: index + 1,
              Kişi: row.label,
              'Satılan Arsa': row.sales,
              'Gelen Para (₺)': row.amount,
              'Kapora Alınan': row.deposits,
              'Rezerve Edilen': row.reservations,
              'Rezerv → Kapora (%)': reservationToDeposit(row) ?? '',
              'Kapora → Satış (%)': depositToSale(row) ?? '',
              'Rezerv → Satış (%)': conversionOf(row) ?? '',
              'Devam Eden Rezerv': row.openLands,
              'Boşa Çıkan Rezerv': row.lostLands,
              'Ortalama Satış Süresi (gün)': averageDays(row.saleDays) ?? '',
              'Bekleyen İş (bugün)': waitingCount(row),
              'Geciken İş (bugün)': row.late,
            })),
          },
        ],
        `rapor-kisiler-${fileSuffix}.xlsx`,
      );
    }
  };

  const dateInputs = (
    <div className="flex w-full flex-wrap items-end gap-4 border-t border-slate-100 pt-3">
      {(['from', 'to'] as const).map(field => (
        <label key={field} className="text-sm font-medium text-slate-600">
          {field === 'from' ? 'Şu tarihten' : 'Şu tarihe kadar'}
          <input
            type="date"
            value={range[field] ?? ''}
            max={field === 'from' ? range.to ?? undefined : undefined}
            min={field === 'to' ? range.from ?? undefined : undefined}
            onChange={event => {
              const next = { ...range, [field]: event.target.value || null };
              updateParams({ donem: 'custom', baslangic: next.from, bitis: next.to });
            }}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-800 focus:border-blue-400 focus:outline-none"
          />
        </label>
      ))}
    </div>
  );

  return (
    <div className="w-full space-y-5">
      {/* Başlık */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {tab === 'region' ? 'Bölgelere Göre Satışlar' : 'Kişilere Göre Satışlar'}
          </h1>
          <p className="mt-2 text-lg text-slate-500">
            {tab === 'region'
              ? 'Hangi bölgede ne kadar sattığını, portföyünün ne durumda olduğunu tek bakışta gör.'
              : 'Kim önde, kim rezervini satışa çeviriyor, kimin işi bekliyor?'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={tab === 'personnel' && !leaderboardQuery.data}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          <Download size={16} />
          Excel olarak indir
        </button>
      </div>

      {/* Dönem ve (bölge raporunda) tapu tipi seçimi */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white p-3 sm:px-5">
        <PillGroup<Preset>
          label="Dönem"
          options={[...PRESETS, { value: 'custom', label: 'Tarih seç…' }]}
          value={preset}
          onChange={value => {
            // "Tarih seç" o anki dönemin tarihleriyle başlar.
            updateParams({
              donem: value,
              baslangic: value === 'custom' ? range.from : null,
              bitis: value === 'custom' ? range.to : null,
            });
          }}
        />
        {tab === 'region' && (
          <div className="lg:border-l lg:border-slate-200 lg:pl-6">
            <PillGroup
              label="Tapu tipi"
              options={OWNERSHIP_OPTIONS}
              value={ownershipFilter}
              onChange={value => updateParams({ tip: OWNERSHIP_OPTIONS.find(item => item.value === value)?.param ?? null })}
            />
          </div>
        )}
        {preset === 'custom' && dateInputs}
      </div>

      {tab === 'region' && (
        <>
          {/* Nerede olduğumuz: Türkiye › Marmara › İstanbul */}
          {crumbs.length > 1 && <nav aria-label="Konum" className="flex flex-wrap items-center gap-2 text-lg">
            <button
              type="button"
              onClick={crumbs[crumbs.length - 2].onClick}
              className="mr-2 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-base font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <ArrowLeft size={18} />
              Geri
            </button>
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <span key={crumb.label} className="flex items-center gap-2">
                  {index === 0 && <Home size={18} className="text-slate-400" />}
                  {last ? (
                    <span className="font-bold text-slate-900">{crumb.label}</span>
                  ) : (
                    <button type="button" onClick={crumb.onClick} className="font-medium text-blue-600 hover:underline">
                      {crumb.label}
                    </button>
                  )}
                  {!last && <ChevronRight size={18} className="text-slate-300" />}
                </span>
              );
            })}
          </nav>}

          <RevenueHero
            place={placeName}
            period={periodText}
            amount={placeTotals.amount}
            sales={placeTotals.sales}
            trend={revenue.trend}
            bestMonth={revenue.bestMonth}
            months={revenue.months}
            chartTitle={preset === 'year' ? 'Aylık ciro' : '12 aylık ciro'}
          />

          <div className="grid gap-5 lg:grid-cols-2">
            <SalesFunnel
              period={periodText}
              reservations={placeTotals.reservations}
              deposits={placeTotals.deposits}
              sales={placeTotals.sales}
            />
            <PortfolioNow
              counts={countStatuses(placeEvents)}
              standalone={ownershipFilter === 'HISSELI' ? 0 : ownershipTotals.MUSTAKIL.lands}
              shared={ownershipFilter === 'MUSTAKIL' ? 0 : ownershipTotals.HISSELI.lands}
            />
          </div>

          {level !== 'land' && (
            <PlaceOverview
              title={nextLevelName}
              columnLabel={level === 'region' ? 'Bölge' : level === 'il' ? 'İl' : 'İlçe'}
              rows={placeRows}
              showMap={level === 'region'}
              onOpen={openPlace}
            />
          )}

          <OwnershipShare standalone={ownershipTotals.MUSTAKIL} shared={ownershipTotals.HISSELI} />

          {cityFilter && (
            <LandList
              title={`${placeName} arsaları`}
              rows={placeLandRows}
              status={statusFilter}
              onStatusChange={setStatusFilter}
              onOpen={landId => openLand(landId)}
            />
          )}
        </>
      )}

      {tab === 'personnel' && (
        <>
          {(leaderboardQuery.isError || allTimeQuery.isError) && <p role="alert" className="text-red-600">Kişi bilgileri yüklenemedi.</p>}
          {(leaderboardQuery.isLoading || allTimeQuery.isLoading) && <p className="text-slate-500">Yükleniyor...</p>}
          {leaderboardQuery.data && allTimeQuery.data && (
            person ? (
              <>
                <PersonDetail
                  key={person.username}
                  person={person}
                  people={people}
                  period={periodText}
                  onBack={() => updateParams({ kisi: null, durum: null })}
                  onOpenLand={openLand}
                />
                <LandList
                  title={`${person.label} – ilgilendiği arsalar`}
                  rows={personLandRows}
                  status={statusFilter}
                  onStatusChange={setStatusFilter}
                  onOpen={landId => openLand(landId)}
                />
              </>
            ) : (
              <PeopleOverview
                people={people}
                period={periodText}
                onOpen={username => updateParams({ kisi: username, durum: null })}
              />
            )
          )}
        </>
      )}
    </div>
  );
}
