import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BusinessBadge } from '../../components/competition.tsx';
import { ConfirmDialog } from '../../components/overlays.tsx';
import { Checkbox, Chip, EmptyState, ErrorBlock, Field, LoadingBlock, TextInput } from '../../components/ui.tsx';
import { ApiError, api, downloadCsv } from '../../lib/api.ts';
import { formatDate, formatDateTime } from '../../lib/format.ts';
import { useApi } from '../../lib/hooks.ts';
import type { ApplicationsReport, Competition, CompetitionJudge } from '../../lib/types.ts';
import { useAuth } from '../../state/AuthContext.tsx';
import { useToast } from '../../state/ToastContext.tsx';

const answerText = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(', ') : value ?? '');

function JudgesSection({ competition, onChange }: { competition: Competition; onChange: () => void }) {
  const { canEdit } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ judges: CompetitionJudge[] }>(`/admin/competitions/${competition.id}/judges`);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [sendInvite, setSendInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CompetitionJudge | null>(null);
  const judgingUrl = `${window.location.origin}/judging`;

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const result = await api.post<{ judge: CompetitionJudge; inviteSent: boolean | null }>(`/admin/competitions/${competition.id}/judges`, {
        email,
        name,
        sendInvite,
      });
      if (result.inviteSent === false) toast.error(`Added ${result.judge.email}, but the invitation email could not be sent. Share ${judgingUrl} with them.`);
      else toast.success(result.inviteSent ? `Added and invited ${result.judge.email}.` : `Added ${result.judge.email}.`);
      setEmail('');
      setName('');
      reload();
      onChange();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : 'Could not add that judge.');
    } finally {
      setBusy(false);
    }
  }

  async function resend(judge: CompetitionJudge) {
    try {
      await api.post(`/admin/competitions/${competition.id}/judges/${judge.id}/invite`);
      toast.success(`Invitation sent to ${judge.email}.`);
      reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'That did not work.');
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.delete(`/admin/competitions/${competition.id}/judges/${removing.id}`);
      toast.success(`${removing.name ?? removing.email} is no longer a judge.`);
      setRemoving(null);
      reload();
      onChange();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="judges-heading" className="card p-4 sm:p-5">
      <h2 id="judges-heading" className="text-lg font-bold text-navy-800">Judges</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        Add judges by email. Once they sign in, or create an account, with that email address, they can read submitted applications and score
        them at <span className="font-semibold text-slate-700">{judgingUrl}</span>. Judges only see their own scores.
      </p>

      {canEdit && (
        <form onSubmit={add} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
          <Field label="Email" required>
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="judge@example.com" autoComplete="off" />
          </Field>
          <Field label="Name">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Optional" />
          </Field>
          <button type="submit" className="btn-primary" disabled={busy || !email.trim()}>
            Add judge
          </button>
          <div className="sm:col-span-3">
            <Checkbox label="Email them an invitation" checked={sendInvite} onChange={setSendInvite} />
          </div>
          {formError && <p className="text-sm font-semibold text-urgent sm:col-span-3" role="alert">{formError}</p>}
        </form>
      )}

      {loading && !data && <LoadingBlock label="Loading judges" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && data.judges.length === 0 && <p className="mt-4 text-sm text-slate-500">No judges yet.</p>}
      {data && data.judges.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100">
          {data.judges.map((judge) => (
            <li key={judge.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-navy-800">{judge.name ?? judge.email}</p>
                {judge.name && <p className="truncate text-xs text-slate-500">{judge.email}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {judge.hasAccount ? <Chip tone="green">Can judge</Chip> : <Chip tone="amber">Waiting for them to sign up</Chip>}
                  <span>
                    {judge.scoredCount} of {competition.applicationCount ?? 0} scored
                  </span>
                  {judge.inviteSentAt && <span>Invited {formatDate(judge.inviteSentAt)}</span>}
                </div>
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  {!judge.hasAccount && (
                    <button type="button" className="btn-quiet" onClick={() => resend(judge)}>
                      {judge.inviteSentAt ? 'Resend invite' : 'Send invite'}
                    </button>
                  )}
                  <button type="button" className="btn-quiet text-urgent" onClick={() => setRemoving(judge)}>Remove</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!removing}
        title="Remove judge"
        message={`Remove ${removing?.name ?? removing?.email ?? ''}? They lose access straight away${
          removing?.scoredCount ? `, and their ${removing.scoredCount} ${removing.scoredCount === 1 ? 'score is' : 'scores are'} deleted` : ''
        }.`}
        busy={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}

function ApplicationsSection({ competition, version }: { competition: Competition; version: number }) {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<ApplicationsReport>(`/admin/competitions/${competition.id}/applications`, [version]);
  const [openId, setOpenId] = useState<string | null>(null);

  async function download() {
    try {
      await downloadCsv(
        `/admin/competitions/${competition.id}/applications?format=csv`,
        `${competition.title.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40) || 'competition'}-applications.csv`,
      );
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'The download did not work.');
    }
  }

  return (
    <section aria-labelledby="applications-heading" className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="applications-heading" className="text-lg font-bold text-navy-800">Applications</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Ranked by average score across judges who scored every criterion.
            {data && data.draftCount > 0 && ` ${data.draftCount} more ${data.draftCount === 1 ? 'person has' : 'people have'} started but not submitted.`}
          </p>
        </div>
        <button type="button" className="btn-ghost" onClick={download} disabled={!data?.applications.length}>Download spreadsheet</button>
      </div>

      {data && data.rubric.length === 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Add a rubric (Edit the competition) so judges can score applications.
        </p>
      )}
      {loading && !data && <LoadingBlock label="Loading applications" />}
      {error && <ErrorBlock message={error} onRetry={reload} />}
      {data && data.applications.length === 0 && (
        <EmptyState
          title="No applications yet"
          message={competition.application.enabled ? 'Submitted applications will appear here.' : 'Turn on applications when you edit the competition.'}
          icon="✉"
        />
      )}

      {data && data.applications.length > 0 && (
        <ol className="mt-4 space-y-2">
          {data.applications.map((app, index) => {
            const expanded = openId === app.id;
            return (
              <li key={app.id} className="rounded-lg border border-slate-200">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50"
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : app.id)}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy-50 text-sm font-bold text-navy-700">
                    {app.averageTotal === null ? '–' : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <BusinessBadge business={app.business} fallbackName={app.ventureName} size="sm" />
                    <span className="mt-1 block truncate pl-12 text-xs text-slate-500">
                      {app.applicant.name} · submitted {formatDate(app.submittedAt)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold text-navy-800">
                      {app.averageTotal === null ? 'Not scored' : `${app.averageTotal} / ${data.maxTotal}`}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {app.completeCount} of {data.judges.length} {data.judges.length === 1 ? 'judge' : 'judges'}
                    </span>
                  </span>
                </button>

                {expanded && (
                  <div className="space-y-4 border-t border-slate-100 p-3 sm:p-4">
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                      <a href={`mailto:${app.applicant.email}`} className="font-semibold text-teal-700 hover:underline">{app.applicant.email}</a>
                      {app.business && (
                        <a href={`/businesses/${app.business.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal-700 hover:underline">
                          Business profile <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {app.business?.website && (
                        <a href={app.business.website} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal-700 hover:underline">
                          Website <span aria-hidden="true">↗</span>
                        </a>
                      )}
                    </p>

                    {data.rubric.length > 0 && app.scores.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[28rem] text-sm">
                          <thead>
                            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                              <th className="py-1 pr-3 font-semibold">Judge</th>
                              {data.rubric.map((c) => (
                                <th key={c.id} className="py-1 pr-3 font-semibold">{c.label} <span className="font-normal">/{c.maxScore}</span></th>
                              ))}
                              <th className="py-1 font-semibold">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {app.scores.map((sheet) => (
                              <tr key={sheet.judgeId}>
                                <td className="py-1.5 pr-3 font-medium text-slate-700">{sheet.judgeName}</td>
                                {data.rubric.map((c) => (
                                  <td key={c.id} className="py-1.5 pr-3">{sheet.scores[c.id] ?? '–'}</td>
                                ))}
                                <td className="py-1.5 font-semibold">{sheet.complete ? sheet.total : <span className="text-xs font-normal text-amber-700">In progress</span>}</td>
                              </tr>
                            ))}
                            <tr className="bg-slate-50 font-semibold">
                              <td className="py-1.5 pr-3">Average</td>
                              {data.rubric.map((c) => (
                                <td key={c.id} className="py-1.5 pr-3">{app.criterionAverages[c.id] ?? '–'}</td>
                              ))}
                              <td className="py-1.5">{app.averageTotal ?? '–'}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {app.scores.some((s) => s.comment) && (
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Judge comments</h3>
                        <ul className="mt-1 space-y-2">
                          {app.scores.filter((s) => s.comment).map((s) => (
                            <li key={s.judgeId} className="rounded-lg bg-slate-50 p-2 text-sm">
                              <span className="font-semibold text-navy-800">{s.judgeName}:</span>{' '}
                              <span className="whitespace-pre-line text-slate-700">{s.comment}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <dl className="space-y-3">
                      {data.questions.map((q) => (
                        <div key={q.id}>
                          <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{q.label}</dt>
                          <dd className="mt-0.5 whitespace-pre-line text-sm text-slate-700">{answerText(app.answers[q.id]) || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="text-xs text-slate-400">Last updated {formatDateTime(app.updatedAt)}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Admin > Competitions > one competition: its judges and the scored applications. */
export function CompetitionReviewPage() {
  const { id } = useParams();
  const { data, loading, error, reload } = useApi<{ competition: Competition }>(id ? `/admin/competitions/${id}` : null);
  const [version, setVersion] = useState(0);

  if (loading && !data) return <LoadingBlock label="Loading competition" />;
  if (error || !data) return <ErrorBlock message={error ?? 'That competition no longer exists.'} onRetry={reload} />;
  const { competition } = data;
  const changed = () => {
    reload();
    setVersion((v) => v + 1);
  };

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/competitions" className="inline-flex min-h-[36px] items-center text-sm font-semibold text-teal-700 hover:underline">
          <span aria-hidden="true">←</span>&nbsp;Competitions
        </Link>
        <h1 className="text-2xl font-bold text-navy-800">{competition.title}</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {competition.application.enabled
            ? competition.application.open
              ? `Taking applications${competition.application.closesAt ? ` until ${formatDateTime(competition.application.closesAt)}` : ''}.`
              : 'Applications are closed.'
            : 'Applications are off for this competition.'}{' '}
          {competition.rubric?.length
            ? `Rubric: ${competition.rubric.length} ${competition.rubric.length === 1 ? 'criterion' : 'criteria'}, ${competition.rubric.reduce((s, c) => s + c.maxScore, 0)} points.`
            : 'No rubric yet.'}
        </p>
      </div>
      <JudgesSection competition={competition} onChange={changed} />
      <ApplicationsSection competition={competition} version={version} />
    </div>
  );
}
