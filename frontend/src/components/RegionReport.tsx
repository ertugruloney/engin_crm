// Bölgelere Göre Satışlar raporunun görsel parçaları; Panel ve PillGroup'u kişi raporu da kullanır (tasarım: "Bölgelere Göre Satışlar - yeni tasarım.pdf", 1. sayfa).
// Hesaplar ReportsPage'de yapılır; buradaki parçalar yalnızca gösterir.
import type { ReactNode } from 'react';
import { REGIONS } from '../regions';
import type { LandStatus } from '../types';
import { fullMoney, money, number } from '../reportFormat';
import { withSuffix } from '../turkishSuffix';

const PANEL = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6';

const STATUS_ROWS: { status: LandStatus; label: string; color: string }[] = [
  { status: 'TAPU', label: 'Satıldı', color: 'bg-emerald-600' },
  { status: 'KAPORA_ALINDI', label: 'Kapora alındı', color: 'bg-blue-600' },
  { status: 'REZERV', label: 'Rezerve', color: 'bg-amber-500' },
  { status: 'BOS', label: 'Boşta', color: 'bg-slate-300' },
];

export type StatusCounts = Record<LandStatus, number>;

export function Panel({ title, hint, aside, children }: { title: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={PANEL}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

// Dönem ve tapu tipi seçimi için yan yana küçük düğmeler.
export function PillGroup<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span className="mr-2 text-sm font-medium text-slate-500">{label}</span>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            value === option.value ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export type MonthBar = { key: string; label: string; fullLabel: string; amount: number };
export type Trend = { percent: number | null; label: string } | null;

// Koyu özet: dönemin cirosu, önceki döneme göre değişim ve aylık çubuklar.
export function RevenueHero({
  place,
  period,
  amount,
  sales,
  trend,
  bestMonth,
  months,
  chartTitle,
}: {
  place: string;
  period: string;
  amount: number;
  sales: number;
  trend: Trend;
  bestMonth: { key: string; label: string } | null;
  months: MonthBar[];
  chartTitle: string;
}) {
  const max = Math.max(0, ...months.map(month => month.amount));
  // Küçük tutarlarda çubuk yazıları "0" görünmesin diye birim bin liraya iner.
  const [unit, divider] = max >= 1_000_000 ? ['milyon', 1_000_000] : ['bin', 1_000];
  const stats = [
    { value: String(sales), label: 'tapu verildi' },
    ...(sales > 0 ? [{ value: money(amount / sales, { short: true, digits: 2 }), label: 'satış başı ortalama' }] : []),
    ...(bestMonth ? [{ value: bestMonth.label, label: 'en iyi ay' }] : []),
  ];
  return (
    <section className="grid gap-8 rounded-2xl bg-[#0f1b3d] p-6 text-white lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col">
        <p className="text-sm font-medium text-blue-200">{place} · {period} ciro</p>
        <p className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl" title={fullMoney(amount)}>{money(amount)}</p>
        {trend && (
          <p
            className={`mt-3 self-start rounded-full px-3 py-1 text-sm font-semibold ${
              trend.percent === null || trend.percent === 0
                ? 'bg-white/10 text-blue-100'
                : trend.percent > 0 ? 'bg-emerald-400/15 text-emerald-300' : 'bg-red-400/15 text-red-300'
            }`}
          >
            {trend.percent === null
              ? `${trend.label} satış yok`
              : trend.percent === 0
                ? `${trend.label} göre aynı`
                : `${trend.percent > 0 ? '▲' : '▼'} %${number(Math.abs(trend.percent), 0)} ${trend.label} göre`}
          </p>
        )}
        <dl className="mt-auto flex flex-wrap gap-x-8 gap-y-4 pt-8">
          {stats.map(stat => (
            <div key={stat.label} className="flex flex-col-reverse">
              <dt className="text-sm text-blue-200">{stat.label}</dt>
              <dd className="text-xl font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <figure className="min-w-0">
        <figcaption className="text-sm font-medium text-blue-200">{chartTitle} (₺ {unit})</figcaption>
        <ol className="mt-4 flex h-48 items-stretch gap-1 border-b border-white/15 sm:gap-2.5">
          {months.map(month => (
            <li key={month.key} title={`${month.fullLabel}: ${fullMoney(month.amount)}`} className="flex min-w-0 flex-1 flex-col justify-end">
              <span className="sr-only">{month.fullLabel}: {fullMoney(month.amount)}</span>
              {month.amount > 0 && (
                <>
                  <span aria-hidden="true" className="mb-1 text-center text-[10px] text-blue-100 sm:text-xs">
                    {number(month.amount / divider)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`block min-h-1 rounded-t-md ${month.key === bestMonth?.key ? 'bg-blue-400' : 'bg-[#4a5f95]'}`}
                    style={{ height: `${(month.amount / max) * 85}%` }}
                  />
                </>
              )}
            </li>
          ))}
        </ol>
        <div aria-hidden="true" className="mt-2 flex gap-1 sm:gap-2.5">
          {months.map(month => (
            <span key={month.key} className="min-w-0 flex-1 text-center text-[10px] text-blue-200 sm:text-xs">{month.label}</span>
          ))}
        </div>
      </figure>
    </section>
  );
}

export function SalesFunnel({ period, reservations, deposits, sales }: { period: string; reservations: number; deposits: number; sales: number }) {
  const max = Math.max(reservations, deposits, sales);
  const steps = [
    { label: 'Rezerve', value: reservations, color: 'bg-amber-500 text-slate-900' },
    { label: 'Kapora', value: deposits, color: 'bg-blue-600 text-white', from: reservations, text: ['rezervelerin', 'kaporaya döndü'] },
    { label: 'Satıldı', value: sales, color: 'bg-emerald-600 text-white', from: deposits, text: ['kaporaların', 'tapuya döndü'] },
  ];
  return (
    <Panel title="Satış hunisi" hint={`${period === 'Tüm zamanlar' ? 'Bugüne kadar' : period} yapılan işlemler: rezervasyondan tapuya kaçı ulaştı?`}>
      <ol className="space-y-2">
        {steps.map(step => (
          <li key={step.label}>
            {/* Önceki dönemde başlayan işlemler yüzünden oran %100'ü aşarsa yazılmaz. */}
            {step.text && step.from > 0 && step.value <= step.from && (
              <p className="mb-2 pl-20 text-sm text-slate-500">
                ↓ {step.text[0]} <strong className="text-slate-800">%{withSuffix(Math.round((step.value / step.from) * 100))}</strong> {step.text[1]}
              </p>
            )}
            <div className="flex items-center">
              <span className="w-20 shrink-0 text-sm font-medium text-slate-600">{step.label}</span>
              <div className="min-w-0 flex-1">
                {step.value > 0 ? (
                  <div
                    className={`flex h-11 min-w-12 items-center rounded-lg px-4 font-bold ${step.color}`}
                    style={{ width: `${(step.value / max) * 100}%` }}
                  >
                    {step.value}
                  </div>
                ) : (
                  <div className="flex h-11 items-center rounded-lg bg-slate-100 px-4 font-bold text-slate-500">0</div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function StatusBar({ segments, total, className }: { segments: { label: string; value: number; color: string }[]; total: number; className: string }) {
  return (
    <div
      role="img"
      aria-label={segments.map(item => `${item.label}: ${item.value}`).join(', ')}
      className={`flex gap-0.5 overflow-hidden rounded-full bg-slate-100 ${className}`}
    >
      {segments.filter(item => item.value > 0).map(item => (
        <span key={item.label} title={`${item.label}: ${item.value}`} className={item.color} style={{ width: `${(item.value / total) * 100}%` }} />
      ))}
    </div>
  );
}

export function PortfolioNow({
  counts,
  standalone,
  shared,
}: {
  counts: StatusCounts;
  standalone: number;
  shared: number;
}) {
  const total = standalone + shared;
  const parts = [
    ...(standalone > 0 ? [`${standalone} müstakil arsa`] : []),
    ...(shared > 0 ? [`${shared} hisse`] : []),
  ];
  return (
    <Panel
      title="Portföy şu an"
      hint={parts.length === 2 ? `${parts.join(' + ')} = ${total} satılabilir birim` : parts[0] ?? 'Henüz arsa yok'}
    >
      <StatusBar
        className="h-4"
        total={total}
        segments={STATUS_ROWS.map(item => ({ label: item.label, value: counts[item.status], color: item.color }))}
      />
      <dl className="mt-4 grid grid-cols-2 gap-3">
        {STATUS_ROWS.map(item => (
          <div key={item.status} className="rounded-xl bg-slate-50 px-4 py-3">
            <dt className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <span className={`h-2.5 w-2.5 rounded-full ${item.status === 'BOS' ? 'bg-slate-400' : item.color}`} />
              {item.label}
            </dt>
            <dd className="mt-0.5 text-2xl font-bold text-slate-900">{counts[item.status]}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export type PlaceRow = { name: string; amount: number; total: number; counts: StatusCounts };

// Ciroya göre açıktan koyuya beş ton (karekök: tek büyük bölge varken orta bölgeler de ayırt edilsin).
const SHADES = [
  'bg-blue-100 text-slate-900',
  'bg-blue-200 text-slate-900',
  'bg-blue-300 text-slate-900',
  'bg-blue-600 text-white',
  'bg-blue-800 text-white',
];
const shadeOf = (amount: number, max: number) =>
  SHADES[max > 0 ? Math.min(SHADES.length - 1, Math.max(0, Math.ceil(Math.sqrt(amount / max) * SHADES.length) - 1)) : 0];

// Bölgelerin haritadaki kabaca yeri (6 sütunlu ızgara).
const TILE_POSITIONS: Record<string, string> = {
  Marmara: 'col-start-1 col-span-2 row-start-1',
  Karadeniz: 'col-start-3 col-span-4 row-start-1',
  Ege: 'col-start-1 col-span-1 row-start-2 row-span-2',
  'İç Anadolu': 'col-start-2 col-span-3 row-start-2',
  'Doğu Anadolu': 'col-start-5 col-span-2 row-start-2',
  Akdeniz: 'col-start-2 col-span-3 row-start-3',
  'Güneydoğu Anadolu': 'col-start-5 col-span-2 row-start-3',
};

function RegionTiles({ rows, onOpen }: { rows: PlaceRow[]; onOpen: (name: string) => void }) {
  const max = Math.max(0, ...rows.map(row => row.amount));
  return (
    <div className="grid auto-rows-[6rem] grid-cols-6 gap-1.5 self-start">
      {REGIONS.map(({ label }) => {
        const row = rows.find(item => item.name === label);
        const base = `flex min-w-0 flex-col justify-between rounded-xl p-2 text-left sm:p-3 ${TILE_POSITIONS[label]}`;
        if (!row || row.total === 0) {
          return (
            <div key={label} className={`${base} border border-dashed border-slate-300 bg-slate-50 text-slate-500`}>
              <span className="text-xs font-semibold sm:text-sm">{label}</span>
              <span className="text-xs sm:text-sm">Henüz arsa yok</span>
            </div>
          );
        }
        return (
          <button
            key={label}
            type="button"
            onClick={() => onOpen(label)}
            title={`${label}: ${fullMoney(row.amount)}`}
            className={`${base} transition hover:ring-2 hover:ring-blue-500 hover:ring-offset-1 ${shadeOf(row.amount, max)}`}
          >
            <span className="text-xs font-semibold sm:text-sm">{label}</span>
            <span className="text-sm font-bold sm:text-lg sm:leading-tight">{row.amount > 0 ? money(row.amount, { short: true }) : 'Satış yok'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PlaceOverview({
  title,
  columnLabel,
  rows,
  showMap = false,
  onOpen,
}: {
  title: string;
  columnLabel: string;
  rows: PlaceRow[];
  // Türkiye görünümünde solda harita durur; il ve ilçelerde tablo tek başınadır.
  showMap?: boolean;
  onOpen: (name: string) => void;
}) {
  return (
    <Panel
      title={title}
      hint={showMap ? 'Renk koyulaştıkça ciro artar. Ayrıntı için bölgeye tıkla.' : 'Ayrıntı için satıra tıkla.'}
      aside={showMap && (
        <div aria-hidden="true" className="flex items-center gap-2 text-sm text-slate-500">
          az
          <span className="flex gap-0.5">
            {SHADES.map(shade => <span key={shade} className={`h-2.5 w-5 rounded-sm ${shade}`} />)}
          </span>
          çok
        </div>
      )}
    >
      <div className={showMap ? 'grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]' : ''}>
        {showMap && <RegionTiles rows={rows} onOpen={onOpen} />}
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-slate-500">
                <th className="px-3 py-3 text-left font-semibold">{columnLabel}</th>
                <th className="px-3 py-3 text-right font-semibold">Ciro</th>
                <th className="hidden w-2/5 px-3 py-3 text-left font-semibold sm:table-cell">Durum</th>
                <th className="px-3 py-3 text-right font-semibold">Satılan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(row => {
                const empty = row.total === 0;
                return (
                  <tr
                    key={row.name}
                    onClick={empty ? undefined : () => onOpen(row.name)}
                    className={empty ? 'text-slate-400' : 'cursor-pointer text-slate-900 hover:bg-blue-50/60'}
                  >
                    <td className="px-3 py-3 font-semibold">
                      {empty ? row.name : (
                        <button
                          type="button"
                          onClick={event => {
                            event.stopPropagation();
                            onOpen(row.name);
                          }}
                          className="text-left"
                        >
                          {row.name}
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-bold" title={fullMoney(row.amount)}>{money(row.amount, { short: true })}</td>
                    <td className="hidden px-3 py-3 sm:table-cell">
                      <StatusBar
                        className="h-2"
                        total={row.total}
                        segments={[
                          { label: 'Satıldı', value: row.counts.TAPU, color: 'bg-emerald-600' },
                          { label: 'Kapora + rezerve', value: row.counts.KAPORA_ALINDI + row.counts.REZERV, color: 'bg-amber-500' },
                          { label: 'Boşta', value: row.counts.BOS, color: 'bg-slate-300' },
                        ]}
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right text-slate-600">{row.counts.TAPU} / {row.total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-3 py-3 text-xs text-slate-500">
            {[['Satıldı', 'bg-emerald-600'], ['Kapora + rezerve', 'bg-amber-500'], ['Boşta', 'bg-slate-400']].map(([label, color]) => (
              <span key={label} className="hidden items-center gap-1.5 sm:flex">
                <span className={`h-2 w-2 rounded-full ${color}`} />
                {label}
              </span>
            ))}
            <span className="sm:ml-auto">Ciro seçili dönemin, durum ve satılan bugünün rakamıdır.</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

export type OwnershipStats = { sales: number; amount: number; lands: number; available: number };

function ShareCard({ label, share, stats, unit, unitGenitive, color, track, textColor }: {
  label: string;
  share: number;
  stats: OwnershipStats;
  unit: string;
  unitGenitive: string;
  color: string;
  track: string;
  textColor: string;
}) {
  const radius = 40;
  const length = 2 * Math.PI * radius;
  return (
    <section className={`${PANEL} flex items-center gap-5`}>
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={radius} fill="none" stroke={track} strokeWidth="16" />
          <circle cx="50" cy="50" r={radius} fill="none" stroke={color} strokeWidth="16" strokeDasharray={`${(share / 100) * length} ${length}`} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-slate-900">%{share}</span>
      </div>
      <div className="min-w-0">
        <h2 className={`flex items-center gap-2 text-sm font-semibold ${textColor}`}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
          {label}
        </h2>
        <p className="text-2xl font-extrabold tracking-tight text-slate-900" title={fullMoney(stats.amount)}>{money(stats.amount)}</p>
        <p className="mt-1 text-sm text-slate-500">
          {stats.sales} {unit} satıldı · {stats.lands > 0 ? `${stats.lands} ${unitGenitive} ${stats.available > 0 ? `${withSuffix(stats.available)} boşta` : 'hiçbiri boşta değil'}` : `henüz ${unit} yok`}
        </p>
      </div>
    </section>
  );
}

// Dönem cirosunun müstakil ve hisseli satışlara dağılımı (tapu tipi seçiminden etkilenmez).
export function OwnershipShare({ standalone, shared }: { standalone: OwnershipStats; shared: OwnershipStats }) {
  const total = standalone.amount + shared.amount;
  const standaloneShare = total > 0 ? Math.round((standalone.amount / total) * 100) : 0;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <ShareCard label="Müstakil" share={standaloneShare} stats={standalone} unit="arsa" unitGenitive="arsanın" color="#0ea5e9" track="#ede9fe" textColor="text-sky-700" />
      <ShareCard label="Hisseli" share={total > 0 ? 100 - standaloneShare : 0} stats={shared} unit="hisse" unitGenitive="hissenin" color="#8b5cf6" track="#e0f2fe" textColor="text-violet-700" />
    </div>
  );
}
