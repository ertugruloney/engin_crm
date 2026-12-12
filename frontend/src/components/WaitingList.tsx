import type { ReactNode } from 'react';
import { formatDate, initials } from '../customerDisplay';
import { DAY_LIMITS, placeOf } from '../followUp';
import type { WaitingItem, WaitingStatus } from '../followUp';
import { STEPS, TONES, customerOf, dayText, leftText } from '../waitingDisplay';
import WhatsAppButton from './WhatsAppButton';

function Deadline({ item, limit }: { item: WaitingItem; limit: number }) {
  const tone = TONES[item.urgency];
  return (
    <div title={`${formatDate(item.since.toISOString())} tarihinden beri bekliyor`}>
      <div className={`h-1.5 overflow-hidden rounded-full ${tone.track}`}>
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.min(100, (item.days / limit) * 100)}%` }} />
      </div>
      <div className="mt-1 flex justify-between gap-2 text-xs font-semibold">
        <span className="text-slate-800">{dayText(item.days)}</span>
        <span className={tone.text}>{leftText(item.left)}</span>
      </div>
    </div>
  );
}

// compact: yarım genişlikteki kartta satışçı sütunu yerine ad, parselin altına yazılır.
export default function WaitingList({
  items,
  status,
  representativeOf,
  onOpen,
  compact = false,
}: {
  items: WaitingItem[];
  status: WaitingStatus;
  representativeOf?: (landId: number) => string | undefined;
  onOpen: (landId: number, nextStep: boolean) => void;
  compact?: boolean;
}) {
  const limit = DAY_LIMITS[status];
  const columns = compact
    ? 'sm:grid-cols-[minmax(0,1fr)_8rem_auto]'
    : 'sm:grid-cols-[minmax(0,1fr)_10rem_auto] lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(10rem,1.5fr)_11rem]';
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      {!compact && (
        <div className={`hidden gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-500 lg:grid ${columns}`}>
          <span>Müşteri ve parsel</span>
          <span>Satışçı</span>
          <span>{limit} günlük süre</span>
          <span className="text-right">İşlem</span>
        </div>
      )}
      <ul className="divide-y divide-slate-200">
        {items.map(item => {
          const { land } = item;
          const representative = representativeOf?.(land.id);
          return (
            <li key={land.id} className={`grid items-center gap-3 px-4 py-3 sm:gap-4 ${columns}`}>
              <button type="button" onClick={() => onOpen(land.id, false)} className="group flex min-w-0 items-center gap-3 text-left">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${TONES[item.urgency].avatar}`}>
                  {land.customer_name ? initials(land.customer_name) : '—'}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900 group-hover:text-blue-700">{customerOf(land)}</span>
                  <span className="block text-sm text-slate-500">{placeOf(land)}</span>
                  {representative && <span className={`block text-sm text-slate-500 ${compact ? '' : 'lg:hidden'}`}>{representative}</span>}
                </span>
              </button>
              {!compact && <span className="hidden truncate text-sm text-slate-600 lg:block">{representative ?? '—'}</span>}
              <Deadline item={item} limit={limit} />
              <div className="flex items-center justify-end gap-2">
                <WhatsAppButton
                  variant="square"
                  phone={land.customer_phone}
                  label={`${land.customer_name || 'Müşteri'} ile WhatsApp'tan yazış`}
                  message={STEPS[status].message(land)}
                />
                <button
                  type="button"
                  onClick={() => onOpen(land.id, true)}
                  className="h-10 flex-1 whitespace-nowrap rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white transition-colors hover:bg-slate-700 sm:flex-none"
                >
                  {STEPS[status].button}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function MoreButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-3 rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-200">
      {children}
    </button>
  );
}
