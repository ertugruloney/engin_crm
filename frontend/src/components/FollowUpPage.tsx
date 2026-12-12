import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, CheckCircle2, FileCheck2, Minus, Plus, Search, Zap } from 'lucide-react';
import { getLands, getSalesLeaderboard } from '../api';
import { formatCurrency, formatDate } from '../customerDisplay';
import { DAY_LIMITS, daysBetween, lastTransition, parseLocalDate, placeOf, recentMovements, waitingItems } from '../followUp';
import type { Movement, Urgency, WaitingItem } from '../followUp';
import { withSuffix } from '../turkishSuffix';
import type { Land } from '../types';
import { TONES, customerOf } from '../waitingDisplay';
import WaitingList, { MoreButton } from './WaitingList';
import WhatsAppButton from './WhatsAppButton';

// Takip ekranı: geçmişi değil, bugün kimin aranması gerektiğini gösterir.

const PANEL = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6';
const EMPTY_LANDS: Land[] = [];
const RESERVATION_PREVIEW = 4;

// preview: "daha göster"e basılmadan görünen satır sayısı (en acil grupta daha çok).
const GROUPS: { urgency: Urgency; title: string; chip: string; summary: string; hint: string; preview: number }[] = [
  { urgency: 'late', title: 'Gecikti', chip: 'Gecikti', summary: 'gecikti', hint: `${DAY_LIMITS.KAPORA_ALINDI} günü geçti, hemen ara`, preview: 10 },
  { urgency: 'soon', title: 'Bu hafta gecikecek', chip: 'Bu hafta', summary: 'bu hafta gecikecek', hint: '7 günden az kaldı', preview: 3 },
  { urgency: 'ok', title: 'Zamanı var', chip: 'Zamanı var', summary: 'zamanı var', hint: 'Henüz acil değil', preview: 2 },
];

const MOVEMENT_TEXT: Record<Movement['status'], string> = {
  REZERV: 'arsayı rezerve etti',
  KAPORA_ALINDI: 'kapora verdi',
  TAPU: 'tapusunu aldı',
};

const monthName = (date: Date) => date.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
const normalize = (text: string) => text.toLocaleLowerCase('tr-TR');
type DueItem = { key: string; land: Land; due: Date; amount: number; order: string };

const dueItems = (lands: Land[], from: Date, to: Date): DueItem[] =>
  lands
    .filter(land => land.status === 'TAPU')
    .flatMap(land =>
      (land.installment_plan ?? []).map((item, index, plan) => ({
        key: `${land.id}-${index}`,
        land,
        due: parseLocalDate(item.due_date),
        amount: Number(item.amount),
        order: `${index + 1}/${plan.length}. taksit`,
      })),
    )
    .filter(item => item.due >= from && item.due < to)
    .sort((a, b) => a.due.getTime() - b.due.getTime());

type Totals = { sales: number; amount: number; deposits: number; reservations: number };

// Raporlar sayfasıyla aynı sayım kuralları (son kapora, hâlâ tapuluysa son tapu, her rezerv).
const totalsBetween = (lands: Land[], from: Date, to: Date): Totals => {
  const inside = (date: Date | null) => date !== null && date >= from && date < to;
  const result: Totals = { sales: 0, amount: 0, deposits: 0, reservations: 0 };
  for (const land of lands) {
    result.reservations += land.status_history.filter(
      item => item.status === 'REZERV' && inside(new Date(item.transitioned_at)),
    ).length;
    if (inside(lastTransition(land, 'KAPORA_ALINDI'))) result.deposits += 1;
    if (land.status === 'TAPU' && inside(lastTransition(land, 'TAPU'))) {
      result.sales += 1;
      result.amount += Number(land.sale_price ?? 0);
    }
  }
  return result;
};

function PanelHead({ title, count, hint, aside }: { title: string; count?: number; hint: string; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          {title}{count !== undefined && <span className="font-semibold text-slate-500"> ({count})</span>}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">{hint}</p>
      </div>
      {aside}
    </div>
  );
}

function StatCard({ dot, label, value, hint, late = false }: { dot: string; label: string; value: ReactNode; hint: string; late?: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-600">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        {label}
      </p>
      <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{value}</p>
      <p className={`mt-1 text-sm ${late ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{hint}</p>
    </div>
  );
}

function AllGood({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-emerald-50 px-4 py-6 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check size={22} /></span>
      <p className="mt-3 font-bold text-emerald-900">Her şey yolunda</p>
      <p className="mt-1 max-w-xs text-sm text-emerald-800">{children}</p>
      {action}
    </div>
  );
}

export default function FollowUpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [urgencyFilter, setUrgencyFilter] = useState<Urgency | 'all'>('all');
  const [search, setSearch] = useState('');
  const [representativeFilter, setRepresentativeFilter] = useState('');
  const [expanded, setExpanded] = useState<Urgency[]>([]);
  const [showAllReservations, setShowAllReservations] = useState(false);
  const depositsRef = useRef<HTMLElement>(null);
  const reservationsRef = useRef<HTMLElement>(null);

  const landsQuery = useQuery({ queryKey: ['lands'], queryFn: getLands });
  // Arsayı en son rezerve eden kişi (satış da ona yazılır) satış tablosundan okunur.
  const leaderboardQuery = useQuery({ queryKey: ['salesLeaderboard', 'follow-up'], queryFn: () => getSalesLeaderboard() });
  const lands = landsQuery.data ?? EMPTY_LANDS;

  const data = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const monthAfter = new Date(now.getFullYear(), now.getMonth() + 2, 1);
    const previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    // Geçen ayın aynı gününün sonuna kadar; kısa aylarda ay sonunu aşmaz.
    const previousEnd = new Date(
      Math.min(new Date(now.getFullYear(), now.getMonth() - 1, now.getDate() + 1).getTime(), monthStart.getTime()),
    );
    return {
      today: now,
      previousLastDay: new Date(previousEnd.getFullYear(), previousEnd.getMonth(), previousEnd.getDate() - 1),
      daysToMonthEnd: daysBetween(now, nextMonth) - 1,
      reservations: waitingItems(lands, 'REZERV', now),
      deposits: waitingItems(lands, 'KAPORA_ALINDI', now),
      movements: recentMovements(lands, 4),
      installments: [
        { title: monthName(monthStart), items: dueItems(lands, monthStart, nextMonth) },
        { title: monthName(nextMonth), items: dueItems(lands, nextMonth, monthAfter) },
      ].filter(month => month.items.length > 0),
      current: totalsBetween(lands, monthStart, nextMonth),
      previous: totalsBetween(lands, previousStart, previousEnd),
    };
  }, [lands]);

  const representativeByLand = useMemo(() => {
    const latest = new Map<number, { username: string; at: string }>();
    for (const row of leaderboardQuery.data?.results ?? []) {
      for (const item of row.lands) {
        const at = item.reserved_at ?? '';
        const known = latest.get(item.land_id);
        if (!known || at > known.at) latest.set(item.land_id, { username: row.username, at });
      }
    }
    return latest;
  }, [leaderboardQuery.data]);

  if (landsQuery.isLoading) return <div className="flex-1 py-12 text-center text-slate-500">Takip listesi hazırlanıyor...</div>;
  if (landsQuery.isError) {
    return <div role="alert" className="text-red-600">Veriler yüklenemedi: {landsQuery.error.message}</div>;
  }

  const { today, deposits, reservations, current, previous, daysToMonthEnd } = data;
  const representativeOf = (landId: number) => representativeByLand.get(landId)?.username;
  const openLand = (landId: number, openNextStep: boolean) =>
    navigate(`/land/${landId}`, { state: { from: location.pathname, openNextStep } });
  const countOf = (items: WaitingItem[], urgency: Urgency) => items.filter(item => item.urgency === urgency).length;

  const lateDeposits = countOf(deposits, 'late');
  const soonDeposits = countOf(deposits, 'soon');
  const lateReservations = countOf(reservations, 'late');

  const query = normalize(search.trim());
  const matchingDeposits = deposits.filter(item =>
    (!representativeFilter || representativeOf(item.land.id) === representativeFilter)
    && (!query || normalize(`${item.land.customer_name} ${placeOf(item.land)} ${item.land.mahalle}`).includes(query)));
  const representatives = [...new Set(deposits.map(item => representativeOf(item.land.id)).filter(name => name !== undefined))]
    .sort((a, b) => a.localeCompare(b, 'tr'));
  const isFiltered = Boolean(query || representativeFilter);
  const visibleGroups = GROUPS
    .filter(group => urgencyFilter === 'all' || urgencyFilter === group.urgency)
    .map(group => ({ ...group, items: matchingDeposits.filter(item => item.urgency === group.urgency) }))
    .filter(group => group.items.length > 0)
    .map(group => {
      const showAll = isFiltered || urgencyFilter !== 'all' || expanded.includes(group.urgency);
      return { ...group, shown: showAll ? group.items : group.items.slice(0, group.preview) };
    });
  const hasHidden = visibleGroups.some(group => group.shown.length < group.items.length);

  const resetFilters = (urgency: Urgency | 'all') => {
    setUrgencyFilter(urgency);
    setSearch('');
    setRepresentativeFilter('');
  };
  const goToDeposits = (urgency: Urgency) => {
    resetFilters(urgency);
    depositsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const goToReservations = () => {
    setShowAllReservations(true);
    reservationsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Öncelik sırası: geciken kapora, geciken rezerv, bu hafta dolacak kapora; hiçbiri yoksa yeşil kutu.
  const oldest = (item: WaitingItem) => `En eskisi ${customerOf(item.land)} (${item.land.il} / ${item.land.ilce}), ${item.days}. günde.`;
  const priority = lateDeposits > 0
    ? {
        tone: 'late' as const,
        title: `${lateDeposits} kaporanın ${DAY_LIMITS.KAPORA_ALINDI} günlük süresi doldu.`,
        detail: [
          oldest(deposits[0]),
          lateReservations > 0 && `${lateReservations} rezervin de kapora süresi geçti.`,
          soonDeposits > 0 && `${soonDeposits} kapora da bu hafta gecikecek.`,
        ].filter(Boolean).join(' '),
        button: 'Gecikenleri gör',
        onClick: () => goToDeposits('late'),
      }
    : lateReservations > 0
      ? {
          tone: 'late' as const,
          title: `${lateReservations} rezervin ${DAY_LIMITS.REZERV} günlük kapora süresi doldu.`,
          detail: [oldest(reservations[0]), soonDeposits > 0 && `${soonDeposits} kapora da bu hafta gecikecek.`].filter(Boolean).join(' '),
          button: 'Gecikenleri gör',
          onClick: goToReservations,
        }
      : soonDeposits > 0
        ? {
            tone: 'soon' as const,
            title: `${soonDeposits} kaporanın süresi bu hafta doluyor.`,
            detail: oldest(deposits[0]),
            button: 'Bu haftakileri gör',
            onClick: () => goToDeposits('soon'),
          }
        : null;
  const bannerStyle = priority?.tone === 'late'
    ? { box: 'border-red-200 bg-red-50', icon: 'bg-red-600', label: 'text-red-700', title: 'text-red-950', detail: 'text-red-800', button: 'bg-red-600 hover:bg-red-700' }
    : { box: 'border-amber-200 bg-amber-50', icon: 'bg-amber-500', label: 'text-amber-800', title: 'text-amber-950', detail: 'text-amber-900', button: 'bg-amber-700 hover:bg-amber-800' };

  const comparisons = [
    { label: 'Rezerve edilen', now: current.reservations, before: previous.reservations, format: String },
    { label: 'Kapora alınan', now: current.deposits, before: previous.deposits, format: String },
    { label: 'Satılan arsa', now: current.sales, before: previous.sales, format: String },
    { label: 'Satış tutarı', now: current.amount, before: previous.amount, format: formatCurrency },
  ];
  const dayRange = (lastDay: Date) =>
    `${lastDay.getDate() === 1 ? '1' : `1–${lastDay.getDate()}`} ${lastDay.toLocaleDateString('tr-TR', { month: 'long' })}`;
  const todayText = `${today.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}, ${today.toLocaleDateString('tr-TR', { weekday: 'long' })}`;
  const shownReservations = showAllReservations ? reservations : reservations.slice(0, RESERVATION_PREVIEW);

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Takip</h1>
          <p className="mt-1 text-slate-600">Satışa dönüşecek işlerin, önem sırasıyla.</p>
        </div>
        <p className="text-sm text-slate-500">{todayText}</p>
      </div>

      {priority ? (
        <section className={`flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:p-5 ${bannerStyle.box}`}>
          <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white ${bannerStyle.icon}`}><Zap size={20} /></span>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${bannerStyle.label}`}>Bugünün önceliği</p>
              <h2 className={`text-lg font-bold ${bannerStyle.title}`}>{priority.title}</h2>
              <p className={`text-sm ${bannerStyle.detail}`}>{priority.detail}</p>
            </div>
          </div>
          <button type="button" onClick={priority.onClick} className={`shrink-0 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-colors ${bannerStyle.button}`}>
            {priority.button} →
          </button>
        </section>
      ) : (
        <section className="flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white"><CheckCircle2 size={20} /></span>
          <div>
            <h2 className="text-lg font-bold text-emerald-950">Bugün geciken iş yok.</h2>
            <p className="text-sm text-emerald-800">Bu hafta süresi dolacak kapora da yok.</p>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          dot="bg-blue-600"
          label="Tapu bekleyen kapora"
          value={deposits.length}
          hint={lateDeposits > 0 ? `${withSuffix(lateDeposits)} gecikti` : deposits.length > 0 ? 'Geciken yok' : 'Bekleyen kapora yok'}
          late={lateDeposits > 0}
        />
        <StatCard
          dot="bg-amber-500"
          label="Kapora bekleyen rezerv"
          value={reservations.length}
          hint={lateReservations > 0 ? `${withSuffix(lateReservations)} gecikti` : reservations.length > 0 ? 'Geciken yok' : 'Bekleyen rezerv yok'}
          late={lateReservations > 0}
        />
        <StatCard
          dot="bg-emerald-600"
          label="Bu ay tapu"
          value={current.sales}
          hint={deposits.length > 0 ? `${deposits.length} kapora tapu bekliyor` : 'Tapu bekleyen kapora yok'}
        />
        <StatCard
          dot="bg-slate-400"
          label="Ayın bitmesine"
          value={daysToMonthEnd === 0 ? 'Son gün' : `${daysToMonthEnd} gün`}
          hint={deposits.length > 0 ? 'Bekleyen tapuları ay bitmeden kapat' : 'Bekleyen tapu yok'}
        />
      </div>

      <section ref={depositsRef} className={`${PANEL} scroll-mt-4`}>
        <PanelHead
          title="Tapu bekleyen kaporalar"
          count={deposits.length}
          hint={`En acil olan en üstte. Kapora alındıktan sonra ${DAY_LIMITS.KAPORA_ALINDI} gün içinde tapu verilmeli.`}
          aside={hasHidden && (
            <button type="button" onClick={() => setExpanded(['late', 'soon', 'ok'])} className="shrink-0 text-sm font-semibold text-blue-700 hover:text-blue-800">
              Tümünü aç →
            </button>
          )}
        />
        {deposits.length === 0 ? (
          <AllGood>Tapu bekleyen kapora yok. Kapora alındığında burada görünecek.</AllGood>
        ) : (
          <>
            <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
              {GROUPS.map(group => {
                const count = countOf(deposits, group.urgency);
                return count > 0 && <div key={group.urgency} className={TONES[group.urgency].bar} style={{ flexGrow: count }} />;
              })}
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              {GROUPS.map(group => (
                <span key={group.urgency}>
                  <strong className={group.urgency === 'ok' ? 'text-emerald-700' : TONES[group.urgency].text}>{countOf(deposits, group.urgency)}</strong> {group.summary}
                </span>
              ))}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {[{ urgency: 'all' as const, chip: 'Hepsi' }, ...GROUPS].map(option => {
                const selected = urgencyFilter === option.urgency;
                const count = option.urgency === 'all' ? matchingDeposits.length : countOf(matchingDeposits, option.urgency);
                return (
                  <button
                    key={option.urgency}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setUrgencyFilter(option.urgency)}
                    className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-colors ${
                      selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${option.urgency === 'all' ? 'bg-slate-400' : TONES[option.urgency].dot}`} />
                    {option.chip}
                    <span className={selected ? 'text-slate-300' : 'text-slate-500'}>{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="flex h-11 w-full items-center gap-2 rounded-lg border border-slate-200 px-3 focus-within:ring-2 focus-within:ring-blue-500 sm:w-72">
                <Search size={16} className="shrink-0 text-slate-500" />
                <span className="sr-only">Kapora ara</span>
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Müşteri, il veya ada ara"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"
                />
              </label>
              <label className="flex h-11 w-full items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 focus-within:ring-2 focus-within:ring-blue-500 sm:w-auto">
                Satışçı
                <select
                  value={representativeFilter}
                  onChange={event => setRepresentativeFilter(event.target.value)}
                  className="min-w-28 flex-1 bg-transparent font-semibold text-slate-900 outline-none"
                >
                  <option value="">Hepsi</option>
                  {representatives.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            </div>

            {visibleGroups.map(group => (
              <div key={group.urgency} className="mt-5">
                <h3 className="mb-3 flex flex-wrap items-center gap-2 font-bold text-slate-900">
                  <span className={`h-2 w-2 rounded-full ${TONES[group.urgency].dot}`} />
                  {group.title}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${TONES[group.urgency].badge}`}>{group.items.length}</span>
                  <span className="text-sm font-normal text-slate-500">{group.hint}</span>
                </h3>
                <WaitingList items={group.shown} status="KAPORA_ALINDI" representativeOf={representativeOf} onOpen={openLand} />
                {group.shown.length < group.items.length && (
                  <MoreButton onClick={() => setExpanded(open => [...open, group.urgency])}>
                    {group.items.length - group.shown.length} müşteri daha göster
                  </MoreButton>
                )}
              </div>
            ))}
            {visibleGroups.length === 0 && (
              <div className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                <p>Bu seçime uyan kapora yok.</p>
                <button type="button" onClick={() => resetFilters('all')} className="mt-2 font-semibold text-blue-700 hover:text-blue-800">Filtreleri temizle</button>
              </div>
            )}
          </>
        )}
      </section>

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <section ref={reservationsRef} className={`${PANEL} scroll-mt-4`}>
          <PanelHead
            title="Kapora bekleyen rezervler"
            count={reservations.length}
            hint={`Rezerve edildikten sonra ${DAY_LIMITS.REZERV} gün içinde kapora alınmalı.`}
          />
          {reservations.length === 0 ? (
            <AllGood
              action={(
                <Link to="/board" state={{ status: 'BOS' }} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800">
                  <Plus size={16} /> Yeni rezerv ekle
                </Link>
              )}
            >
              Kapora bekleyen rezerv yok. Yeni bir rezerv olduğunda burada görünecek.
            </AllGood>
          ) : (
            <>
              <WaitingList compact items={shownReservations} status="REZERV" representativeOf={representativeOf} onOpen={openLand} />
              {shownReservations.length < reservations.length && (
                <MoreButton onClick={() => setShowAllReservations(true)}>
                  {reservations.length - shownReservations.length} müşteri daha göster
                </MoreButton>
              )}
            </>
          )}
        </section>

        <section className={PANEL}>
          <PanelHead
            title="Son hareketler"
            hint="Satış hattında en son ne oldu?"
            aside={<Link to="/activity-calendar" className="shrink-0 text-sm font-semibold text-blue-700 hover:text-blue-800">Tümü →</Link>}
          />
          <ol>
            {data.movements.map(item => {
              const representative = representativeOf(item.land.id);
              return (
                <li key={item.key} className="relative flex gap-3 pb-5 before:absolute before:bottom-1 before:left-[17px] before:top-10 before:w-0.5 before:bg-slate-200">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold ${
                    item.status === 'TAPU' ? 'bg-emerald-100 text-emerald-800' : item.status === 'REZERV' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                  }`}>
                    {item.status === 'TAPU' ? <FileCheck2 size={16} /> : item.status === 'REZERV' ? <Plus size={16} /> : '₺'}
                  </span>
                  <button type="button" onClick={() => openLand(item.land.id, false)} className="group min-w-0 text-left">
                    <span className="block text-xs text-slate-500">
                      {formatDate(item.at.toISOString())}{representative ? ` · ${representative}` : ''}
                    </span>
                    <span className="block text-slate-900 group-hover:text-blue-700"><strong>{customerOf(item.land)}</strong> {MOVEMENT_TEXT[item.status]}</span>
                    <span className="block text-sm text-slate-500">{placeOf(item.land)}</span>
                  </button>
                </li>
              );
            })}
            <li className="flex items-center gap-3 text-sm text-slate-500">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100"><Minus size={14} /></span>
              {data.movements.length > 0 ? 'Daha eski hareketler için "Tümü"ne tıkla.' : 'Henüz hareket yok.'}
            </li>
          </ol>
        </section>
      </div>

      {data.installments.length > 0 && (
        <section className={PANEL}>
          <PanelHead
            title="Vadesi gelen taksitler"
            hint="Bu ay ve gelecek ay. Ödemeler sistemde tutulmadığı için ödenmiş taksitler de listede görünür."
          />
          <div className="space-y-5">
            {data.installments.map(month => (
              <div key={month.title}>
                <div className="mb-2 flex items-baseline justify-between gap-3 text-sm font-bold text-slate-900">
                  <h3>{month.title}</h3>
                  <span>Toplam {formatCurrency(month.items.reduce((sum, item) => sum + item.amount, 0))}</span>
                </div>
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {month.items.map(item => {
                    const left = daysBetween(today, item.due);
                    const dueText = formatDate(item.due.toISOString());
                    return (
                      <li key={item.key} className="flex items-center gap-3 px-4 py-3">
                        <button type="button" onClick={() => openLand(item.land.id, false)} className="group min-w-0 flex-1 text-left">
                          <span className="block font-semibold text-slate-900 group-hover:text-blue-700">{customerOf(item.land)}</span>
                          <span className="block text-sm text-slate-500">{placeOf(item.land)}</span>
                          <span className="block text-sm text-slate-500">{item.order} · vadesi {dueText}</span>
                        </button>
                        <span className="shrink-0 text-right">
                          <span className="block font-bold text-slate-900">{formatCurrency(item.amount)}</span>
                          <span className="block text-xs text-slate-500">
                            {left === 0 ? 'bugün' : left > 0 ? `${left} gün kaldı` : `vadesi ${-left} gün önceydi`}
                          </span>
                        </span>
                        <WhatsAppButton
                          variant="square"
                          phone={item.land.customer_phone}
                          label={`${item.land.customer_name || 'Müşteri'} ile WhatsApp'tan yazış`}
                          message={`Merhaba ${item.land.customer_name}, Engin Arsa'dan yazıyorum. ${placeOf(item.land)} için ${dueText} vadeli ${formatCurrency(item.amount)} tutarındaki taksitinizi hatırlatmak istedim. Ödediyseniz bu mesajı dikkate almayın.`}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={PANEL}>
        <PanelHead
          title="Bu ay nasıl gidiyor?"
          hint={`${dayRange(today)}, geçen ayın aynı günleriyle (${dayRange(data.previousLastDay)}) karşılaştırma.`}
        />
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {comparisons.map(item => {
            const difference = item.now - item.before;
            return (
              <div key={item.label} className="min-w-0 rounded-xl bg-slate-50 p-4">
                <dt className="text-sm font-medium text-slate-600">{item.label}</dt>
                <dd className="mt-1 break-words text-xl font-extrabold text-slate-900 sm:text-2xl">{item.format(item.now)}</dd>
                <dd className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  difference > 0 ? 'bg-emerald-100 text-emerald-800' : difference < 0 ? 'bg-red-100 text-red-800' : 'bg-slate-200 text-slate-700'
                }`}>
                  {difference === 0 ? '= geçen ayla aynı' : `${difference > 0 ? '▲' : '▼'} ${item.format(Math.abs(difference))} ${difference > 0 ? 'fazla' : 'az'}`}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
    </div>
  );
}
