// Kişilere Göre Satışlar: kim önde, kim rezervini satışa çeviriyor, kimin işi bekliyor?
// Görünüm bölge raporuyla aynı dildedir, içerik kişilere özeldir. Hesaplar personStats.ts'te yapılır.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, Gauge, Handshake, Hourglass, Repeat } from 'lucide-react';
import { initials } from '../customerDisplay';
import type { WaitingItem, WaitingStatus } from '../followUp';
import { averageDays, conversionOf, depositToSale, reservationToDeposit, sumEfficiency, waitingCount } from '../personStats';
import type { Efficiency, PersonStats } from '../personStats';
import { fullMoney, money, number } from '../reportFormat';
import { withSuffix } from '../turkishSuffix';
import { Panel } from './RegionReport';
import WaitingList, { MoreButton } from './WaitingList';

const HERO = 'grid gap-8 rounded-2xl bg-[#0f1b3d] p-6 text-white lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]';
const WAITING_PREVIEW = 3;

const daysText = (days: number | null) => (days === null ? '—' : days === 0 ? 'Aynı gün' : `${days} gün`);
const percentText = (value: number | null) => (value === null ? '—' : `%${value}`);

function Avatar({ name, className }: { name: string; className: string }) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full font-bold ${className}`}>
      {initials(name)}
    </span>
  );
}

// Önceki eşdeğer döneme göre ciro değişimi; kıyaslanacak satış yoksa gösterilmez.
function Change({ person, dark = false }: { person: PersonStats; dark?: boolean }) {
  if (!person.previousAmount) return null;
  const percent = Math.round(((person.amount - person.previousAmount) / person.previousAmount) * 100);
  const tone = percent > 0
    ? dark ? 'text-emerald-300' : 'text-emerald-700'
    : percent < 0 ? (dark ? 'text-red-300' : 'text-red-700') : dark ? 'text-blue-200' : 'text-slate-500';
  return (
    <span title={`Önceki dönem: ${fullMoney(person.previousAmount)}`} className={`text-xs font-semibold ${tone}`}>
      {percent === 0 ? '= aynı' : `${percent > 0 ? '▲' : '▼'} %${number(Math.abs(percent), 0)}`}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Tüm kişiler
// ---------------------------------------------------------------------------

function LeaderHero({ people, period, onOpen }: { people: PersonStats[]; period: string; onOpen: (username: string) => void }) {
  const sellers = people.filter(person => person.sales > 0);
  const leader = sellers[0];
  const total = people.reduce((sum, person) => sum + person.amount, 0);
  const sales = people.reduce((sum, person) => sum + person.sales, 0);
  const max = leader?.amount ?? 0;
  return (
    <section className={HERO}>
      <div className="flex flex-col">
        <p className="text-sm font-medium text-blue-200">{period} · en çok satan</p>
        {leader ? (
          <>
            <div className="mt-3 flex items-center gap-4">
              <Avatar name={leader.label} className="h-14 w-14 bg-blue-400 text-lg text-slate-950" />
              <div className="min-w-0">
                <p className="break-words text-2xl font-extrabold tracking-tight sm:text-3xl">{leader.label}</p>
                <p className="mt-0.5 text-blue-100" title={fullMoney(leader.amount)}>{money(leader.amount)} · {leader.sales} tapu</p>
              </div>
            </div>
            {sellers.length > 1 && total > 0 && (
              <p className="mt-4 self-start rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-blue-100">
                Ekip cirosunun %{withSuffix(Math.round((leader.amount / total) * 100))} onun
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-2xl font-extrabold">Bu dönemde satış yok</p>
        )}
        <dl className="mt-auto flex flex-wrap gap-x-8 gap-y-4 pt-8">
          {[
            { value: money(total, { short: true }), label: 'ekip cirosu' },
            { value: String(sales), label: 'tapu verildi' },
            { value: `${sellers.length} / ${people.length}`, label: 'satış yapan kişi' },
          ].map(stat => (
            <div key={stat.label} className="flex flex-col-reverse">
              <dt className="text-sm text-blue-200">{stat.label}</dt>
              <dd className="text-xl font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-blue-200">Satış sıralaması</h2>
        {sellers.length === 0 && <p className="mt-4 text-blue-100">Tapu verildiğinde sıralama burada görünecek.</p>}
        <ol className="mt-3 space-y-1">
          {sellers.slice(0, 6).map((person, index) => (
            <li key={person.username}>
              <button type="button" onClick={() => onOpen(person.username)} className="w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/10">
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">{index + 1}. {person.label}</span>
                  <span className="shrink-0" title={fullMoney(person.amount)}>
                    <Change person={person} dark /> <strong className="ml-1">{money(person.amount, { short: true })}</strong>
                  </span>
                </span>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-white/10">
                  <span
                    className={`block h-full min-w-1 rounded-full ${index === 0 ? 'bg-blue-400' : 'bg-[#6278b5]'}`}
                    style={{ width: `${max > 0 ? (person.amount / max) * 100 : 0}%` }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// Yeterli örneği olanlar arasından en iyisi; kimsede yeterli örnek yoksa eldekiler arasından seçilir.
const bestOf = (people: PersonStats[], sampleOf: (person: PersonStats) => number, minimum: number, compare: (a: PersonStats, b: PersonStats) => number) => {
  const enough = people.filter(person => sampleOf(person) >= minimum);
  return (enough.length > 0 ? enough : people.filter(person => sampleOf(person) > 0)).sort(compare).at(0);
};

function Highlights({ people, onOpen }: { people: PersonStats[]; onOpen: (username: string) => void }) {
  const busiest = bestOf(people, person => person.reservations, 1, (a, b) => b.reservations - a.reservations);
  const converter = bestOf(
    people.filter(person => person.convertedLands > 0),
    person => person.reservedLands,
    3,
    (a, b) => b.convertedLands / b.reservedLands - a.convertedLands / a.reservedLands || b.convertedLands - a.convertedLands,
  );
  const fastest = bestOf(people, person => person.saleDays.length, 2, (a, b) => (averageDays(a.saleDays) ?? 0) - (averageDays(b.saleDays) ?? 0));
  const latest = bestOf(people, person => person.late, 1, (a, b) => b.late - a.late);
  const cards: { title: string; icon: ReactNode; iconStyle: string; person?: PersonStats; detail: string; empty: string; late?: boolean }[] = [
    {
      title: 'En çok rezerv alan', icon: <Handshake size={18} />, iconStyle: 'bg-amber-100 text-amber-800', person: busiest,
      detail: busiest ? `${busiest.reservations} rezerv` : '', empty: 'Bu dönemde rezerv yok',
    },
    {
      title: 'Satışa en iyi çeviren', icon: <Repeat size={18} />, iconStyle: 'bg-emerald-100 text-emerald-800', person: converter,
      detail: converter ? `${percentText(conversionOf(converter))} · ${converter.reservedLands} rezervin ${withSuffix(converter.convertedLands)} satıldı` : '',
      empty: 'Satışa dönen rezerv yok',
    },
    {
      title: 'En hızlı satan', icon: <Gauge size={18} />, iconStyle: 'bg-blue-100 text-blue-800', person: fastest,
      detail: fastest ? averageDays(fastest.saleDays) === 0 ? 'Rezervden tapuya aynı gün' : `Rezervden tapuya ort. ${averageDays(fastest.saleDays)} gün` : '', empty: 'Bu dönemde satış yok',
    },
    latest
      ? { title: 'En çok geciken işi olan', icon: <Hourglass size={18} />, iconStyle: 'bg-red-100 text-red-800', person: latest, detail: `${latest.late} iş gecikti (bugün)`, empty: '', late: true }
      : { title: 'Geciken iş', icon: <Check size={18} />, iconStyle: 'bg-emerald-100 text-emerald-800', detail: '', empty: 'Bugün kimsenin geciken işi yok' },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      {cards.map(card => {
        const content = (
          <>
            <span className="flex items-center gap-2.5 text-sm font-semibold text-slate-600">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${card.iconStyle}`}>{card.icon}</span>
              {card.title}
            </span>
            {card.person && <span className="mt-3 block truncate text-xl font-extrabold text-slate-900">{card.person.label}</span>}
            <span className={`block text-sm ${card.person ? 'mt-0.5' : 'mt-3'} ${card.late ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
              {card.person ? card.detail : card.empty}
            </span>
          </>
        );
        const style = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 text-left';
        const { person } = card;
        return person ? (
          <button key={card.title} type="button" onClick={() => onOpen(person.username)} className={`${style} transition-colors hover:border-blue-400`}>{content}</button>
        ) : (
          <div key={card.title} className={style}>{content}</div>
        );
      })}
    </div>
  );
}

// Yüzde, çubuk ve "24 rezervin 18'i" açıklaması.
function Rate({ value, part, whole, wholeText, color }: { value: number | null; part: number; whole: number; wholeText: string; color: string }) {
  if (value === null) return <span className="text-slate-400">—</span>;
  return (
    <span className="block">
      <span className="flex items-center gap-2">
        <span className="h-2 min-w-10 flex-1 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
        </span>
        <span className="w-11 text-right font-bold text-slate-900">%{value}</span>
      </span>
      <span className="mt-0.5 block text-xs text-slate-500">{whole} {wholeText} {withSuffix(part)}</span>
    </span>
  );
}

const RATES: { label: string; valueOf: (item: Efficiency) => number | null; part: keyof Efficiency; whole: keyof Efficiency; wholeText: string; color: string }[] = [
  { label: 'Rezerv → kapora', valueOf: reservationToDeposit, part: 'depositedLands', whole: 'reservedLands', wholeText: 'rezervin', color: 'bg-blue-600' },
  { label: 'Kapora → satış', valueOf: depositToSale, part: 'convertedLands', whole: 'depositedLands', wholeText: 'kaporanın', color: 'bg-emerald-600' },
  { label: 'Rezerv → satış', valueOf: conversionOf, part: 'convertedLands', whole: 'reservedLands', wholeText: 'rezervin', color: 'bg-emerald-600' },
];

const restText = (item: Efficiency) =>
  [item.openLands > 0 && `${item.openLands} devam ediyor`, item.lostLands > 0 && `${item.lostLands} boşa çıktı`].filter(Boolean).join(' · ');

// Satışçı başına verim: rezervlerin kaçı kaporaya, kaçı satışa döndü; kaç yer, ne kadara satıldı?
function EfficiencyTable({ people, onOpen }: { people: PersonStats[]; onOpen: (username: string) => void }) {
  const active = people
    .filter(person => person.active)
    .sort((a, b) => (conversionOf(b) ?? -1) - (conversionOf(a) ?? -1) || b.convertedLands - a.convertedLands || b.amount - a.amount);
  const rows = [
    ...active.map(person => ({ key: person.username, label: person.label, item: person as Efficiency, sales: person.sales, amount: person.amount, person: true })),
    ...(active.length > 1
      ? [{
          key: 'ekip', label: 'Ekip toplamı', item: sumEfficiency(active), person: false,
          sales: active.reduce((sum, person) => sum + person.sales, 0),
          amount: active.reduce((sum, person) => sum + person.amount, 0),
        }]
      : []),
  ];
  const grid = 'lg:grid lg:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))_5rem_6rem] lg:items-center lg:gap-5';
  return (
    <Panel title="Satışçı verimi" hint="Dönemde aldığı rezervlerin kaçı kaporaya, kaçı satışa döndü? Verimi en yüksek olan üstte.">
      {rows.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-slate-500">Bu dönemde işlem yok.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 text-sm">
          <div aria-hidden="true" className={`hidden bg-slate-50 px-4 py-3 font-semibold text-slate-500 ${grid}`}>
            <span>Kişi</span>
            {RATES.map(rate => <span key={rate.label}>{rate.label}</span>)}
            <span className="text-right">Sattığı yer</span>
            <span className="text-right">Tutar</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {rows.map(row => {
              const name = (
                <>
                  <span className="block break-words font-semibold text-slate-900">{row.label}</span>
                  <span className="block text-xs text-slate-500">{restText(row.item)}</span>
                </>
              );
              return (
                <li key={row.key} className={`space-y-3 px-4 py-3.5 lg:space-y-0 ${grid} ${row.person ? '' : 'bg-slate-50'}`}>
                  {row.person
                    ? <button type="button" onClick={() => onOpen(row.key)} className="min-w-0 text-left hover:underline">{name}</button>
                    : <span className="block min-w-0">{name}</span>}
                  {RATES.map(rate => (
                    <span key={rate.label} className="block min-w-0">
                      <span className="mb-1 block text-xs font-medium text-slate-600 lg:sr-only">{rate.label}</span>
                      <Rate value={rate.valueOf(row.item)} part={row.item[rate.part]} whole={row.item[rate.whole]} wholeText={rate.wholeText} color={rate.color} />
                    </span>
                  ))}
                  <span className="flex justify-between lg:block lg:text-right">
                    <span className="text-slate-600 lg:sr-only">Sattığı yer</span>
                    <strong className="text-slate-900">{row.sales}</strong>
                  </span>
                  <span className="flex justify-between lg:block lg:text-right">
                    <span className="text-slate-600 lg:sr-only">Tutar</span>
                    <strong className="whitespace-nowrap text-slate-900" title={fullMoney(row.amount)}>{money(row.amount, { short: true })}</strong>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            Oranlar, seçili dönemde rezerve edilen arsaların bugünkü durumuna göredir. Sattığı yer ve tutar ise dönemde tapusu verilen bütün satışlardır; daha önce rezerve edilenler de dahildir.
          </p>
        </div>
      )}
    </Panel>
  );
}

function Scoreboard({ people, onOpen }: { people: PersonStats[]; onOpen: (username: string) => void }) {
  const head = 'px-3 py-3 font-semibold';
  return (
    <Panel title="Kişi karnesi" hint="Her kişinin dönemdeki işi ve bugün bekleyenleri. Ayrıntı için kişiye tıkla.">
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 text-right text-slate-500">
              <th className={`${head} text-left`}>Kişi</th>
              <th className={`${head} hidden md:table-cell`}>Rezerv</th>
              <th className={`${head} hidden md:table-cell`}>Kapora</th>
              <th className={`${head} hidden md:table-cell`}>Satış</th>
              <th className={`${head} hidden lg:table-cell`}>Ort. süre</th>
              <th className={`${head} hidden sm:table-cell`}>Bekleyen iş</th>
              <th className={head}>Ciro</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {people.map(person => {
              const waiting = waitingCount(person);
              return (
                <tr key={person.username} onClick={() => onOpen(person.username)} className="cursor-pointer text-right text-slate-900 hover:bg-blue-50/60">
                  <td className="px-3 py-3 text-left">
                    <button
                      type="button"
                      onClick={event => {
                        event.stopPropagation();
                        onOpen(person.username);
                      }}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <Avatar name={person.label} className={`h-10 w-10 text-xs ${person.active ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-500'}`} />
                      <span className="min-w-0">
                        <span className={`block break-words font-semibold ${person.active ? '' : 'text-slate-500'}`}>{person.label}</span>
                        {person.active ? (
                          <span className="block text-xs text-slate-500 md:hidden">
                            {person.reservations} rezerv · {person.deposits} kapora · {person.sales} satış
                          </span>
                        ) : (
                          <span className="block text-xs text-slate-500">Bu dönemde işlemi yok</span>
                        )}
                        {person.late > 0 && <span className="block text-xs font-semibold text-red-700 sm:hidden">{person.late} iş gecikti</span>}
                      </span>
                    </button>
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell">{person.reservations}</td>
                  <td className="hidden px-3 py-3 md:table-cell">{person.deposits}</td>
                  <td className="hidden px-3 py-3 font-semibold md:table-cell">{person.sales}</td>
                  <td className="hidden whitespace-nowrap px-3 py-3 lg:table-cell">{daysText(averageDays(person.saleDays))}</td>
                  <td className="hidden px-3 py-3 sm:table-cell">
                    {waiting === 0 ? <span className="text-slate-400">—</span> : waiting}
                    {person.late > 0 && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{person.late} gecikti</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="block font-bold" title={fullMoney(person.amount)}>{money(person.amount, { short: true })}</span>
                    <Change person={person} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {people.length === 0 && <p className="px-3 py-8 text-center text-slate-500">Henüz kişi yok.</p>}
        <p className="border-t border-slate-100 px-3 py-3 text-xs text-slate-500">
          Ort. süre: rezervden tapuya geçen gün. Bekleyen iş bugünün rakamıdır. Cironun yanındaki ▲▼ önceki döneme göre değişimdir.
        </p>
      </div>
    </Panel>
  );
}

export function PeopleOverview({ people, period, onOpen }: { people: PersonStats[]; period: string; onOpen: (username: string) => void }) {
  return (
    <>
      <LeaderHero people={people} period={period} onOpen={onOpen} />
      <Highlights people={people} onOpen={onOpen} />
      <EfficiencyTable people={people} onOpen={onOpen} />
      <Scoreboard people={people} onOpen={onOpen} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Tek kişi
// ---------------------------------------------------------------------------

// Kişinin değeri, ekipteki diğer kişilerin ortalamasının yanında.
function Comparison({ person, others }: { person: PersonStats; others: PersonStats[] }) {
  const sum = (valueOf: (item: PersonStats) => number) => others.reduce((total, item) => total + valueOf(item), 0);
  const average = (valueOf: (item: PersonStats) => number) => sum(valueOf) / others.length;
  const count = (value: number | null) => (value === null ? '—' : number(value));
  const rows: { label: string; mine: number | null; team: number | null; format: (value: number | null) => string }[] = [
    { label: 'Ciro', mine: person.amount, team: average(item => item.amount), format: value => money(value ?? 0, { short: true }) },
    { label: 'Satış', mine: person.sales, team: average(item => item.sales), format: count },
    { label: 'Rezerv', mine: person.reservations, team: average(item => item.reservations), format: count },
    {
      label: 'Satışa dönüş',
      mine: conversionOf(person),
      team: conversionOf(sumEfficiency(others)),
      format: percentText,
    },
    { label: 'Satış süresi (kısa olan iyi)', mine: averageDays(person.saleDays), team: averageDays(others.flatMap(item => item.saleDays)), format: daysText },
  ];
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-blue-200">
        <h2 className="font-medium">Ekibin geri kalanıyla karşılaştırma</h2>
        <span aria-hidden="true" className="flex gap-4">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-400" />{person.label}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#6278b5]" />Diğerlerinin ortalaması</span>
        </span>
      </div>
      <dl className="mt-4 space-y-4">
        {rows.map(row => {
          const max = Math.max(row.mine ?? 0, row.team ?? 0);
          return (
            <div key={row.label}>
              <dt className="text-sm font-semibold">{row.label}</dt>
              {[{ key: 'mine', name: person.label, value: row.mine, color: 'bg-blue-400' }, { key: 'team', name: 'Diğerlerinin ortalaması', value: row.team, color: 'bg-[#6278b5]' }].map(bar => (
                <dd key={bar.key} className="mt-1 flex items-center gap-3">
                  <span className="sr-only">{bar.name}: </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span className={`block h-full rounded-full ${bar.color}`} style={{ width: `${max > 0 ? ((bar.value ?? 0) / max) * 100 : 0}%` }} />
                  </span>
                  <span className={`w-20 text-right text-sm ${bar.key === 'mine' ? 'font-bold' : 'text-blue-200'}`}>{row.format(bar.value)}</span>
                </dd>
              ))}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

// Tek kişinin verimi: üç oran, diğerlerinin oranı ve rezervlerinin bugünkü durumu.
function EfficiencyPanel({ person, others, period }: { person: PersonStats; others: PersonStats[]; period: string }) {
  const team = sumEfficiency(others);
  const parts = [
    { label: 'Satıldı', value: person.convertedLands, color: 'bg-emerald-600' },
    { label: 'Devam ediyor', value: person.openLands, color: 'bg-amber-500' },
    { label: 'Boşa çıktı', value: person.lostLands, color: 'bg-slate-400' },
  ];
  return (
    <Panel title="Satış verimi" hint={`${period} aldığı rezervlerin ne kadarı kaporaya ve satışa döndü?`}>
      {person.reservedLands === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-slate-500">Bu dönemde aldığı rezerv yok.</p>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {RATES.map(rate => {
              const teamRate = rate.valueOf(team);
              return (
                <div key={rate.label} className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-sm font-medium text-slate-600">{rate.label}</dt>
                  <dd className="mt-1 text-3xl font-extrabold text-slate-900">{percentText(rate.valueOf(person))}</dd>
                  <dd className="mt-1 text-sm text-slate-600">
                    {person[rate.whole] > 0 ? `${person[rate.whole]} ${rate.wholeText} ${withSuffix(person[rate.part])}` : 'Henüz kapora yok'}
                  </dd>
                  {teamRate !== null && <dd className="mt-0.5 text-xs text-slate-500">Diğerleri: %{teamRate}</dd>}
                </div>
              );
            })}
          </dl>
          <h3 className="mt-5 text-sm font-bold text-slate-900">Rezerve ettiği {person.reservedLands} arsa şu an ne durumda?</h3>
          <div aria-hidden="true" className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full">
            {parts.filter(part => part.value > 0).map(part => <div key={part.label} className={part.color} style={{ flexGrow: part.value }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            {parts.map(part => (
              <li key={part.label} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${part.color}`} />
                <strong className="text-slate-900">{part.value}</strong> {part.label.toLocaleLowerCase('tr-TR')}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function WaitingGroup({ title, items, status, onOpen }: { title: string; items: WaitingItem[]; status: WaitingStatus; onOpen: (landId: number, openNextStep: boolean) => void }) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, WAITING_PREVIEW);
  return (
    <div className="mt-5 first:mt-0">
      <h3 className="mb-2 text-sm font-bold text-slate-900">{title} <span className="font-semibold text-slate-500">({items.length})</span></h3>
      <WaitingList compact items={shown} status={status} onOpen={onOpen} />
      {shown.length < items.length && <MoreButton onClick={() => setShowAll(true)}>{items.length - shown.length} müşteri daha göster</MoreButton>}
    </div>
  );
}

export function PersonDetail({
  person,
  people,
  period,
  onBack,
  onOpenLand,
}: {
  person: PersonStats;
  people: PersonStats[];
  period: string;
  onBack: () => void;
  onOpenLand: (landId: number, openNextStep: boolean) => void;
}) {
  // Karşılaştırma ve sıralama yalnızca dönemde işlemi olanlar arasındadır.
  const activePeople = people.filter(item => item.active);
  const others = activePeople.filter(item => item.username !== person.username);
  const rank = activePeople.indexOf(person) + 1;
  const maxCity = Math.max(0, ...person.cities.map(city => city.lands));
  const stats = [
    { value: String(person.reservations), label: 'rezerv' },
    { value: String(person.deposits), label: 'kapora' },
    { value: String(person.sales), label: 'sattığı yer' },
    ...(person.sales > 0 ? [{ value: money(person.amount / person.sales, { short: true, digits: 2 }), label: 'satış başı ortalama' }] : []),
  ];
  return (
    <>
      <nav aria-label="Konum" className="flex flex-wrap items-center gap-2 text-lg">
        <button type="button" onClick={onBack} className="mr-2 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-base font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">
          <ArrowLeft size={18} />
          Tüm kişiler
        </button>
        <ChevronRight size={18} className="text-slate-300" />
        <span className="font-bold text-slate-900">{person.label}</span>
      </nav>

      <section className={HERO}>
        <div className="flex flex-col">
          <div className="flex items-center gap-4">
            <Avatar name={person.label} className="h-14 w-14 bg-blue-400 text-lg text-slate-950" />
            <div className="min-w-0">
              <p className="break-words text-xl font-bold">{person.label}</p>
              <p className="text-sm text-blue-200">{rank > 0 ? `${activePeople.length} kişi içinde ${rank}. sırada` : 'Bu dönemde işlemi yok'}</p>
            </div>
          </div>
          <p className="mt-6 text-sm font-medium text-blue-200">{period} cirosu</p>
          <p className="mt-1 text-4xl font-extrabold tracking-tight" title={fullMoney(person.amount)}>{money(person.amount)}</p>
          {Boolean(person.previousAmount) && <p className="mt-1 text-xs text-blue-200"><Change person={person} dark /> önceki döneme göre</p>}
          <dl className="mt-auto flex flex-wrap gap-x-8 gap-y-4 pt-8">
            {stats.map(stat => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="text-sm text-blue-200">{stat.label}</dt>
                <dd className="text-xl font-bold">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {others.length > 0
          ? <Comparison person={person} others={others} />
          : <p className="self-center text-blue-100">Bu dönemde işlemi olan başka kişi yok, karşılaştırma yapılamıyor.</p>}
      </section>

      <EfficiencyPanel person={person} others={others} period={period} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel
          title="Bekleyen işleri"
          hint={person.late > 0 ? `Bugün ${waitingCount(person)} iş bekliyor, ${withSuffix(person.late)} gecikti.` : 'Bugün müşteriden kapora ya da tapu bekleyen arsaları.'}
        >
          {waitingCount(person) === 0 ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-6 text-center font-semibold text-emerald-900">Bekleyen işi yok.</p>
          ) : (
            <div>
              <WaitingGroup title="Tapu bekleyen kaporalar" items={person.waitingDeposits} status="KAPORA_ALINDI" onOpen={onOpenLand} />
              <WaitingGroup title="Kapora bekleyen rezervler" items={person.waitingReservations} status="REZERV" onOpen={onOpenLand} />
            </div>
          )}
        </Panel>
        <Panel title="Hangi illerde çalışıyor?" hint={`${period} · ilgilendiği arsa sayısına göre.`}>
          {person.cities.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-slate-500">Bu dönemde işlemi yok.</p>
          ) : (
            <ul className="space-y-4">
              {person.cities.slice(0, 6).map(city => (
                <li key={city.name}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold text-slate-900">{city.name}</span>
                    <span className="text-slate-500">{city.lands} arsa{city.sales > 0 && <> · <strong className="text-emerald-700">{city.sales} satış</strong></>}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${(city.lands / maxCity) * 100}%` }} />
                  </div>
                </li>
              ))}
              {person.cities.length > 6 && <li className="text-sm text-slate-500">ve {person.cities.length - 6} il daha</li>}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
