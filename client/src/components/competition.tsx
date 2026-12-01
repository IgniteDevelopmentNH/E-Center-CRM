import type { ReactNode } from 'react';
import { formatDate, formatTime } from '../lib/format.ts';
import type { ApplicationBusiness } from '../lib/types.ts';

/** Shared look for competitions: banners, countdowns, prize and business badges. */

export function TrophyIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
    </svg>
  );
}

export function ClockIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** Five rotating looks so competitions without an image still look distinct. */
const PALETTES = [
  'from-navy-800 via-navy-700 to-teal-700',
  'from-teal-800 via-teal-700 to-navy-700',
  'from-navy-900 via-navy-700 to-navy-600',
  'from-teal-700 via-navy-700 to-navy-900',
  'from-navy-800 via-teal-800 to-teal-600',
];

function paletteFor(id: string) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTES[hash % PALETTES.length]!;
}

/** The competition's image, or a branded gradient with a trophy when it has none. */
export function CompetitionBanner({
  id,
  imageUrl,
  className = '',
  children,
}: {
  id: string;
  imageUrl: string | null;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`relative overflow-hidden ${imageUrl ? 'bg-navy-900' : `bg-gradient-to-br ${paletteFor(id)}`} ${className}`}>
      {imageUrl ? (
        <img src={imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      ) : (
        <>
          <svg className="absolute inset-0 h-full w-full opacity-[0.12]" aria-hidden="true">
            <defs>
              <pattern id={`dots-${id}`} width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.4" fill="white" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#dots-${id})`} />
          </svg>
          <TrophyIcon className="absolute -bottom-6 -right-4 h-40 w-40 text-white/15" />
        </>
      )}
      {children}
    </div>
  );
}

/** "3 days left", "Closes today", "Closed". */
export function timeLeft(iso: string): { label: string; urgent: boolean; passed: boolean } {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return { label: 'Closed', urgent: false, passed: true };
  const hours = ms / 36e5;
  if (hours < 24) return { label: hours < 1 ? 'Closes within the hour' : `${Math.floor(hours)} hours left`, urgent: true, passed: false };
  const days = Math.ceil(hours / 24);
  return { label: `${days} ${days === 1 ? 'day' : 'days'} left`, urgent: days <= 7, passed: false };
}

export function CountdownChip({ iso, className = '' }: { iso: string; className?: string }) {
  const left = timeLeft(iso);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
        left.passed ? 'bg-slate-100 text-slate-500' : left.urgent ? 'bg-amber-100 text-amber-800' : 'bg-teal-50 text-teal-800'
      } ${className}`}
    >
      <ClockIcon className="h-3.5 w-3.5" />
      {left.label}
    </span>
  );
}

export function deadlineText(iso: string) {
  return `${formatDate(iso)} at ${formatTime(iso)}`;
}

/** Logo (or initials), name and tagline of the business behind an application. */
export function BusinessBadge({ business, fallbackName, size = 'md' }: { business: ApplicationBusiness | null; fallbackName?: string; size?: 'sm' | 'md' }) {
  const name = business?.name ?? fallbackName ?? 'Business';
  const box = size === 'sm' ? 'h-9 w-9 text-xs' : 'h-12 w-12 text-sm';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <span className="flex min-w-0 items-center gap-3">
      {business?.logoUrl ? (
        <img src={business.logoUrl} alt="" className={`${box} shrink-0 rounded-lg border border-slate-200 bg-white object-contain`} />
      ) : (
        <span className={`${box} grid shrink-0 place-items-center rounded-lg bg-gradient-to-br from-navy-700 to-teal-700 font-bold text-white`} aria-hidden="true">
          {initials}
        </span>
      )}
      <span className="min-w-0">
        <span className={`block truncate font-bold text-navy-800 ${size === 'sm' ? 'text-sm' : ''}`}>{name}</span>
        {(business?.tagline || business?.industry) && (
          <span className="block truncate text-xs text-slate-500">
            {[business.tagline, business.industry].filter(Boolean).join(' · ')}
          </span>
        )}
      </span>
    </span>
  );
}
