import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BusinessBadge, ClockIcon, CompetitionBanner, CountdownChip, TrophyIcon, deadlineText, timeLeft } from '../../components/competition.tsx';
import { RichText } from '../../components/richText.tsx';
import { EmptyState, ErrorBlock, LoadingBlock } from '../../components/ui.tsx';
import { useApi, useCommunityBase } from '../../lib/hooks.ts';
import type { Competition, CompetitionApplication } from '../../lib/types.ts';
import { useAuth } from '../../state/AuthContext.tsx';

/** Still worth showing as open: an upcoming deadline, or applications being taken. */
const isOpen = (c: Competition) => !!c.nextDeadline || c.application.open;

/** The date that matters most: when applications close, else the next deadline. */
function keyDate(c: Competition): { label: string; iso: string } | null {
  if (c.application.open && c.application.closesAt) return { label: 'Applications close', iso: c.application.closesAt };
  if (c.nextDeadline) return { label: c.nextDeadline.label, iso: c.nextDeadline.dueAt };
  return null;
}

function StatusPill({ competition }: { competition: Competition }) {
  if (competition.application.open) {
    return <span className="rounded-full bg-teal px-2.5 py-1 text-xs font-bold text-white shadow-sm">Applications open</span>;
  }
  if (!isOpen(competition)) {
    return <span className="rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-slate-600 shadow-sm">Closed</span>;
  }
  return null;
}

function CompetitionCard({ competition }: { competition: Competition }) {
  const date = keyDate(competition);
  return (
    <li>
      <Link
        to={`/competitions/${competition.id}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-raised focus-visible:ring-2 focus-visible:ring-teal"
      >
        <CompetitionBanner id={competition.id} imageUrl={competition.imageUrl} className="aspect-[16/8]">
          <div className="absolute inset-0 bg-gradient-to-t from-navy-900/70 via-navy-900/10 to-transparent" aria-hidden="true" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <StatusPill competition={competition} />
          </div>
          {competition.prize && (
            <div className="absolute bottom-3 left-3 right-3">
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-gold px-2.5 py-1 text-sm font-bold text-navy-900 shadow">
                <TrophyIcon className="h-4 w-4 shrink-0" />
                <span className="truncate">{competition.prize}</span>
              </span>
            </div>
          )}
        </CompetitionBanner>
        <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
          <h3 className="text-lg font-bold leading-snug text-navy-800 group-hover:underline">{competition.title}</h3>
          {competition.summary && <p className="line-clamp-2 text-sm text-slate-600">{competition.summary}</p>}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
            {date ? (
              <span className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">{date.label}</span>
                <br />
                {deadlineText(date.iso)}
              </span>
            ) : (
              <span className="text-xs text-slate-500">No deadlines posted</span>
            )}
            {date && <CountdownChip iso={date.iso} />}
          </div>
        </div>
      </Link>
    </li>
  );
}

export function CompetitionsPage() {
  const base = useCommunityBase();
  const { data, loading, error, reload } = useApi<{ competitions: Competition[] }>(`${base}/competitions`);
  const open = data?.competitions.filter(isOpen) ?? [];
  const past = data?.competitions.filter((c) => !isOpen(c)) ?? [];
  const taking = open.filter((c) => c.application.open).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-800 via-navy-700 to-teal-700 px-5 py-7 text-white shadow-raised sm:px-8 sm:py-9">
        <TrophyIcon className="pointer-events-none absolute -right-6 -top-4 h-44 w-44 text-white/10" />
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">UNH Entrepreneurship Center</p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">Competitions</h1>
        <p className="mt-2 max-w-xl text-sm text-white/80 sm:text-base">
          Pitch your venture, win funding and get in front of judges from the ECenter network.
        </p>
        {data && open.length > 0 && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold">
            <span className="h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
            {open.length} open{taking > 0 ? ` · ${taking} taking applications` : ''}
          </p>
        )}
      </header>

      {loading && !data && <LoadingBlock label="Loading competitions" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && data.competitions.length === 0 && (
        <EmptyState title="No competitions right now" message="Upcoming ECenter competitions will be posted here." icon="★" />
      )}

      {open.length > 0 && (
        <section aria-labelledby="open-competitions" className="space-y-4">
          <h2 id="open-competitions" className="text-sm font-bold uppercase tracking-wide text-navy-800">Open now</h2>
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {open.map((competition) => (
              <CompetitionCard key={competition.id} competition={competition} />
            ))}
          </ul>
        </section>
      )}

      {past.length > 0 && (
        <section aria-labelledby="past-competitions" className="space-y-3">
          <h2 id="past-competitions" className="text-sm font-bold uppercase tracking-wide text-slate-500">Past competitions</h2>
          <ul className="card divide-y divide-slate-100">
            {past.map((competition) => (
              <li key={competition.id}>
                <Link to={`/competitions/${competition.id}`} className="flex min-h-[64px] items-center gap-3 p-3 hover:bg-slate-50">
                  <CompetitionBanner id={competition.id} imageUrl={competition.imageUrl} className="h-12 w-16 shrink-0 rounded-lg grayscale" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-navy-800">{competition.title}</span>
                    {competition.prize && <span className="block truncate text-xs text-slate-500">Prize: {competition.prize}</span>}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Apply in the portal: members get the form, guests a sign-in prompt. */
function ApplyPanel({ competition }: { competition: Competition }) {
  const { user, isActiveMember } = useAuth();
  const { data } = useApi<{ application: CompetitionApplication | null }>(
    isActiveMember ? `/community/competitions/${competition.id}/application` : null,
  );
  const mine = data?.application ?? null;
  const { open } = competition.application;
  const applyPath = `/competitions/${competition.id}/apply`;

  let body: ReactNode;
  if (mine?.status === 'submitted') {
    body = (
      <>
        <p className="flex items-center gap-2 text-sm font-semibold text-success">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.7-9.3-4.2 4.2a1 1 0 0 1-1.4 0L6.3 11a1 1 0 1 1 1.4-1.4l1.1 1.1 3.5-3.5a1 1 0 0 1 1.4 1.4Z" /></svg>
          Application submitted
        </p>
        <div className="rounded-lg border border-slate-200 p-2.5">
          <BusinessBadge business={mine.business} fallbackName={mine.ventureName} size="sm" />
        </div>
        <Link to={applyPath} className="btn-ghost w-full">{open ? 'View or edit' : 'View application'}</Link>
      </>
    );
  } else if (!open) {
    body = <p className="text-sm text-slate-600">Applications are closed.</p>;
  } else if (!user) {
    body = (
      <>
        <p className="text-sm text-slate-600">Sign in to apply with a business from your community profile.</p>
        <Link to={`/login?next=${encodeURIComponent(applyPath)}`} className="btn-primary w-full">Sign in to apply</Link>
        <Link to="/signup" className="block text-center text-sm font-semibold text-teal-700 hover:underline">New here? Create an account</Link>
      </>
    );
  } else if (!isActiveMember) {
    body = <p className="text-sm text-slate-600">Applications come from community accounts with a business. Create your community profile to apply.</p>;
  } else {
    body = (
      <>
        <p className="text-sm text-slate-600">
          {mine?.status === 'draft' ? 'You have a draft in progress.' : 'Apply on behalf of a business you have listed in the community.'}
        </p>
        <Link to={applyPath} className="btn-primary w-full">{mine?.status === 'draft' ? 'Continue application' : 'Apply now'}</Link>
      </>
    );
  }

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-navy-800">Apply</h2>
      {body}
    </div>
  );
}

export function CompetitionDetailPage() {
  const { id } = useParams();
  const base = useCommunityBase();
  const { data, loading, error, reload } = useApi<{ competition: Competition }>(id ? `${base}/competitions/${id}` : null);

  if (loading && !data) return <LoadingBlock label="Loading competition" />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorBlock message={error ?? 'That competition is not available.'} onRetry={reload} />
        <Link to="/competitions" className="btn-ghost">All competitions</Link>
      </div>
    );
  }
  const { competition } = data;
  const date = keyDate(competition);
  const open = isOpen(competition);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/competitions" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 hover:underline">
        <span aria-hidden="true">←</span>&nbsp;All competitions
      </Link>

      <CompetitionBanner id={competition.id} imageUrl={competition.imageUrl} className="min-h-[15rem] rounded-2xl shadow-raised sm:min-h-[19rem]">
        <div className="absolute inset-0 bg-gradient-to-t from-navy-900/90 via-navy-900/35 to-navy-900/5" aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 space-y-2 p-5 text-white sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-gold">ECenter competition</span>
            <StatusPill competition={competition} />
          </div>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{competition.title}</h1>
          {competition.summary && <p className="max-w-2xl text-white/85 sm:text-lg">{competition.summary}</p>}
        </div>
      </CompetitionBanner>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_20rem] lg:items-start">
        {/* Key facts + apply: first on phones, a sticky sidebar on desktop. */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:order-2">
          <div className="card space-y-4 p-4 sm:p-5">
            {competition.prize && (
              <div className="rounded-xl bg-gradient-to-br from-gold-100 to-amber-50 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-800">
                  <TrophyIcon className="h-4 w-4" /> Prize
                </p>
                <p className="mt-1 text-lg font-bold leading-snug text-navy-900">{competition.prize}</p>
              </div>
            )}
            {date && (
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{date.label}</p>
                  <p className="text-sm font-semibold text-navy-800">{deadlineText(date.iso)}</p>
                </div>
                <CountdownChip iso={date.iso} />
              </div>
            )}
            {competition.application.enabled && (
              <div className="border-t border-slate-100 pt-4">
                <ApplyPanel competition={competition} />
              </div>
            )}
            {competition.linkUrl && (
              <a
                href={competition.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${competition.application.enabled || !open ? 'btn-ghost' : 'btn-primary'} w-full`}
              >
                {competition.application.enabled ? 'More information' : 'Apply / learn more'} <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </aside>

        <div className="space-y-5 lg:order-1">
          {competition.description && (
            <section aria-labelledby="about" className="card p-5 sm:p-6">
              <h2 id="about" className="mb-3 text-lg font-bold text-navy-800">About this competition</h2>
              <RichText text={competition.description} />
            </section>
          )}

          {competition.eligibility && (
            <section aria-labelledby="eligibility" className="card p-5 sm:p-6">
              <h2 id="eligibility" className="mb-3 text-lg font-bold text-navy-800">Who can enter</h2>
              <RichText text={competition.eligibility} />
            </section>
          )}

          {competition.deadlines.length > 0 && (
            <section aria-labelledby="deadlines" className="card p-5 sm:p-6">
              <h2 id="deadlines" className="mb-4 text-lg font-bold text-navy-800">Key dates</h2>
              <ol className="relative space-y-5 border-l-2 border-slate-200 pl-6">
                {competition.deadlines.map((deadline) => {
                  const left = timeLeft(deadline.dueAt);
                  return (
                    <li key={deadline.id} className="relative">
                      <span
                        className={`absolute -left-[33px] top-0.5 grid h-4 w-4 place-items-center rounded-full ring-4 ring-white ${
                          deadline.passed ? 'bg-slate-300' : left.urgent ? 'bg-amber-500' : 'bg-teal'
                        }`}
                        aria-hidden="true"
                      />
                      <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 ${deadline.passed ? 'opacity-60' : ''}`}>
                        <div>
                          <p className="font-semibold text-navy-800">{deadline.label}</p>
                          <p className="flex items-center gap-1 text-sm text-slate-600">
                            <ClockIcon className="h-3.5 w-3.5" />
                            {deadlineText(deadline.dueAt)}
                          </p>
                        </div>
                        {!deadline.passed && <CountdownChip iso={deadline.dueAt} />}
                        {deadline.passed && <span className="text-xs font-semibold text-slate-500">Passed</span>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
