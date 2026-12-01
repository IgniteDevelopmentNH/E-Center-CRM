import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BusinessBadge } from '../../components/competition.tsx';
import { Chip, EmptyState, ErrorBlock, LoadingBlock, TextArea } from '../../components/ui.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { useApi } from '../../lib/hooks.ts';
import type { JudgingApplication, JudgingCompetition, JudgingQueue } from '../../lib/types.ts';
import { useAuth } from '../../state/AuthContext.tsx';
import { useToast } from '../../state/ToastContext.tsx';

/**
 * Judging, for anyone a competition has assigned as a judge by email. Judges
 * read submitted applications and score them against the rubric; they only
 * ever see their own scores.
 */

const answerText = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(', ') : value ?? '');

function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label="Scored">
      <div className="h-full rounded-full bg-teal" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** /judging -- every competition you judge. */
export function JudgingHomePage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi<{ competitions: JudgingCompetition[] }>('/judging/competitions');

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-navy-800">Judging</h1>
        <p className="mt-1 text-sm text-slate-500">Competitions you've been asked to judge. Your scores are private to you and ECenter staff.</p>
      </div>
      {loading && !data && <LoadingBlock label="Loading" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && data.competitions.length === 0 && (
        <EmptyState
          title="Nothing to judge"
          message={`You're not a judge for any competition under ${user?.email ?? 'this email'}. If the ECenter invited a different address, sign in with that one, and make sure it's verified.`}
          icon="⚖"
        />
      )}
      <ul className="space-y-3">
        {data?.competitions.map((c) => (
          <li key={c.id} className="card">
            <Link to={`/judging/${c.id}`} className="block space-y-2 p-4 hover:bg-slate-50 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-navy-800">{c.title}</h2>
                {c.status === 'archived' && <Chip tone="slate">Archived</Chip>}
                {!c.rubricReady && <Chip tone="amber">Rubric coming soon</Chip>}
              </div>
              {c.summary && <p className="text-sm text-slate-600">{c.summary}</p>}
              <ProgressBar done={c.scoredCount} total={c.submittedCount} />
              <p className="text-sm text-slate-600">
                {c.submittedCount === 0
                  ? 'No applications submitted yet.'
                  : `${c.scoredCount} of ${c.submittedCount} ${c.submittedCount === 1 ? 'application' : 'applications'} scored`}
                {c.applicationsCloseAt && ` · Applications close ${formatDate(c.applicationsCloseAt)}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /judging/:competitionId -- the applications to score. */
export function JudgingQueuePage() {
  const { competitionId } = useParams();
  const { data, loading, error, reload } = useApi<JudgingQueue>(competitionId ? `/judging/competitions/${competitionId}` : null);

  if (loading && !data) return <LoadingBlock label="Loading applications" />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorBlock message={error ?? 'That competition is not available.'} onRetry={reload} />
        <Link to="/judging" className="btn-ghost">All competitions</Link>
      </div>
    );
  }
  const { competition, applications } = data;
  const done = applications.filter((a) => a.myScore?.complete).length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to="/judging" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 hover:underline">
        <span aria-hidden="true">←</span>&nbsp;Judging
      </Link>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-navy-800">{competition.title}</h1>
        <ProgressBar done={done} total={applications.length} />
        <p className="text-sm text-slate-600">{done} of {applications.length} scored</p>
      </div>
      {competition.rubric.length > 0 && (
        <details className="card p-4">
          <summary className="cursor-pointer text-sm font-semibold text-navy-800">Rubric ({competition.maxTotal} points)</summary>
          <ul className="mt-3 space-y-2 text-sm">
            {competition.rubric.map((c) => (
              <li key={c.id}>
                <span className="font-semibold text-navy-800">{c.label}</span> <span className="text-slate-500">(0–{c.maxScore})</span>
                {c.description && <p className="text-slate-600">{c.description}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {applications.length === 0 && <EmptyState title="No applications yet" message="Submitted applications will appear here." icon="✉" />}
      <ul className="card divide-y divide-slate-100">
        {applications.map((app) => (
          <li key={app.id}>
            <Link to={`/judging/${competition.id}/${app.id}`} className="flex min-h-[64px] items-center gap-3 p-4 hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <BusinessBadge business={app.business} fallbackName={app.ventureName} size="sm" />
                <span className="mt-1 block truncate pl-12 text-xs text-slate-500">{app.applicantName} · submitted {formatDate(app.submittedAt)}</span>
              </span>
              {app.myScore?.complete ? (
                <span className="text-right">
                  <Chip tone="green">Scored</Chip>
                  <span className="mt-0.5 block text-xs font-semibold text-slate-600">{app.myScore.total} / {competition.maxTotal}</span>
                </span>
              ) : app.myScore ? (
                <Chip tone="amber">In progress</Chip>
              ) : (
                <Chip tone="slate">To score</Chip>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /judging/:competitionId/:applicationId -- read one application and score it. */
export function JudgingScorePage() {
  const { competitionId, applicationId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<JudgingApplication>(
    competitionId && applicationId ? `/judging/competitions/${competitionId}/applications/${applicationId}` : null,
  );
  const queue = useApi<JudgingQueue>(competitionId ? `/judging/competitions/${competitionId}` : null);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const mine = data?.myScore;
    setScores(Object.fromEntries(Object.entries(mine?.scores ?? {}).map(([k, v]) => [k, String(v)])));
    setComment(mine?.comment ?? '');
    setFormError(null);
  }, [data]);

  if (loading && !data) return <LoadingBlock label="Loading application" />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorBlock message={error ?? 'That application is not available.'} onRetry={reload} />
        <Link to={`/judging/${competitionId ?? ''}`} className="btn-ghost">Back to applications</Link>
      </div>
    );
  }
  const { competition, questions, application } = data;
  const list = queue.data?.applications ?? [];
  const index = list.findIndex((a) => a.id === application.id);
  const nextUnscored = list.find((a, i) => i !== index && !a.myScore?.complete) ?? null;
  const total = competition.rubric.reduce((sum, c) => sum + (Number(scores[c.id]) || 0), 0);
  const filled = competition.rubric.filter((c) => scores[c.id] !== undefined && scores[c.id] !== '').length;

  async function save(goNext: boolean) {
    setBusy(true);
    setFormError(null);
    try {
      const payload = Object.fromEntries(Object.entries(scores).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]));
      const result = await api.put<{ myScore: { complete: boolean } }>(
        `/judging/competitions/${competition.id}/applications/${application.id}/score`,
        { scores: payload, comment },
      );
      toast.success(result.myScore.complete ? 'Score saved.' : 'Saved. Some criteria still need a score.');
      queue.reload();
      if (goNext && nextUnscored) navigate(`/judging/${competition.id}/${nextUnscored.id}`);
      else if (goNext) navigate(`/judging/${competition.id}`);
      else reload();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : 'Your score could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={`/judging/${competition.id}`} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 hover:underline">
          <span aria-hidden="true">←</span>&nbsp;{competition.title}
        </Link>
        {index >= 0 && (
          <div className="flex items-center gap-1 text-sm text-slate-500">
            <button type="button" className="btn-quiet" disabled={index <= 0} onClick={() => navigate(`/judging/${competition.id}/${list[index - 1]!.id}`)}>
              ← Previous
            </button>
            <span>{index + 1} of {list.length}</span>
            <button
              type="button"
              className="btn-quiet"
              disabled={index >= list.length - 1}
              onClick={() => navigate(`/judging/${competition.id}/${list[index + 1]!.id}`)}
            >
              Next →
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
        <article className="card space-y-5 p-4 sm:p-6" aria-labelledby="application-title">
          <div className="space-y-3 border-b border-slate-100 pb-4">
            <h1 id="application-title" className="sr-only">{application.ventureName}</h1>
            <BusinessBadge business={application.business} fallbackName={application.ventureName} />
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-500">
              <span>Applicant: <span className="font-semibold text-slate-700">{application.applicantName}</span></span>
              <span>Submitted {application.submittedAt ? formatDateTime(application.submittedAt) : ''}</span>
              {application.business?.location && <span>{application.business.location}</span>}
            </p>
            {application.business && (
              <p className="flex flex-wrap gap-3 text-sm">
                <Link to={`/businesses/${application.business.id}`} className="font-semibold text-teal-700 hover:underline">Business profile</Link>
                {application.business.website && (
                  <a href={application.business.website} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal-700 hover:underline">
                    Website <span aria-hidden="true">↗</span>
                  </a>
                )}
              </p>
            )}
          </div>
          <dl className="space-y-4">
            {questions.map((q) => (
              <div key={q.id}>
                <dt className="text-sm font-bold text-navy-800">{q.label}</dt>
                <dd className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{answerText(application.answers[q.id]) || '—'}</dd>
              </div>
            ))}
          </dl>
        </article>

        <aside className="card space-y-4 p-4 lg:sticky lg:top-4" aria-labelledby="score-heading">
          <div className="flex items-baseline justify-between">
            <h2 id="score-heading" className="text-lg font-bold text-navy-800">Your score</h2>
            <span className="text-sm font-semibold text-slate-600">{total} / {competition.maxTotal}</span>
          </div>
          {competition.rubric.length === 0 ? (
            <p className="text-sm text-slate-500">The ECenter hasn't added a rubric yet. You can read applications now and score them once it's ready.</p>
          ) : (
            <>
              {competition.rubric.map((c) => (
                <div key={c.id}>
                  <label htmlFor={`score-${c.id}`} className="flex items-baseline justify-between gap-2 text-sm font-semibold text-navy-800">
                    {c.label}
                    <span className="shrink-0 text-xs font-normal text-slate-500">0–{c.maxScore}</span>
                  </label>
                  {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
                  <input
                    id={`score-${c.id}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={c.maxScore}
                    step={0.5}
                    value={scores[c.id] ?? ''}
                    onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))}
                    className="input mt-1"
                  />
                </div>
              ))}
              <div>
                <label htmlFor="judge-comment" className="text-sm font-semibold text-navy-800">Comments</label>
                <p className="text-xs text-slate-500">Optional. Seen by ECenter staff, not the applicant or other judges.</p>
                <TextArea id="judge-comment" rows={4} maxLength={5000} value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
              <p className="text-xs text-slate-500">{filled} of {competition.rubric.length} criteria scored</p>
              {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-urgent" role="alert">{formError}</p>}
              <div className="flex flex-col gap-2">
                <button type="button" className="btn-primary" onClick={() => save(true)} disabled={busy}>
                  {busy ? 'Saving...' : nextUnscored ? 'Save & next' : 'Save & finish'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => save(false)} disabled={busy}>Save</button>
              </div>
              {data.myScore && <p className="text-xs text-slate-400">Last saved {formatDateTime(data.myScore.updatedAt)}</p>}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
