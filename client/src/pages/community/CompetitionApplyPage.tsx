import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/overlays.tsx';
import { Checkbox, Chip, ErrorBlock, Field, LoadingBlock, TextArea, TextInput } from '../../components/ui.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useApi } from '../../lib/hooks.ts';
import type { Answers, Competition, CompetitionApplication, RegistrationQuestion } from '../../lib/types.ts';
import { useToast } from '../../state/ToastContext.tsx';

/** One input per question type. Shared look with the RSVP form. */
export function AnswerField({
  question,
  value,
  onChange,
  disabled,
}: {
  question: RegistrationQuestion;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  disabled?: boolean;
}) {
  const pick = (options: string[]) => (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={question.label}>
      {options.map((option) => (
        <label
          key={option}
          className={`chip min-h-[40px] cursor-pointer border px-3 ${
            value === option ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          <input type="radio" name={question.id} className="sr-only" checked={value === option} disabled={disabled} onChange={() => onChange(option)} />
          {option}
        </label>
      ))}
    </div>
  );
  const picked = Array.isArray(value) ? value : [];

  return (
    <fieldset>
      <legend className="label">
        {question.label}
        {question.required && <span className="ml-0.5 text-urgent">*</span>}
      </legend>
      {question.type === 'yesno' && pick(['Yes', 'No'])}
      {question.type === 'choice' && pick(question.options)}
      {question.type === 'checkboxes' &&
        question.options.map((option) => (
          <Checkbox
            key={option}
            label={option}
            checked={picked.includes(option)}
            onChange={(on) => onChange(on ? [...picked, option] : picked.filter((v) => v !== option))}
          />
        ))}
      {question.type === 'text' && (
        <>
          <TextArea
            rows={5}
            maxLength={5000}
            aria-label={question.label}
            value={typeof value === 'string' ? value : ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
          <p className="mt-0.5 text-right text-xs text-slate-400">{(typeof value === 'string' ? value.length : 0).toLocaleString()} / 5,000</p>
        </>
      )}
    </fieldset>
  );
}

const STATUS_CHIP: Record<CompetitionApplication['status'], { label: string; tone: 'slate' | 'green' | 'amber' }> = {
  draft: { label: 'Draft: not submitted yet', tone: 'amber' },
  submitted: { label: 'Submitted', tone: 'green' },
  withdrawn: { label: 'Withdrawn', tone: 'slate' },
};

/** /competitions/:id/apply -- a member's application to one competition. */
export function CompetitionApplyPage() {
  const { id } = useParams();
  const toast = useToast();
  const competitionState = useApi<{ competition: Competition }>(id ? `/community/competitions/${id}` : null);
  const applicationState = useApi<{ application: CompetitionApplication | null }>(id ? `/community/competitions/${id}/application` : null);
  const [ventureName, setVentureName] = useState('');
  const [answers, setAnswers] = useState<Answers>({});
  const [application, setApplication] = useState<CompetitionApplication | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  useEffect(() => {
    const loaded = applicationState.data?.application ?? null;
    setApplication(loaded);
    if (loaded) {
      setVentureName(loaded.ventureName);
      setAnswers(loaded.answers);
    }
  }, [applicationState.data]);

  if ((competitionState.loading && !competitionState.data) || (applicationState.loading && !applicationState.data)) {
    return <LoadingBlock label="Loading application" />;
  }
  const loadError = competitionState.error ?? applicationState.error;
  if (loadError || !competitionState.data) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorBlock message={loadError ?? 'That competition is not available.'} />
        <Link to={`/competitions/${id ?? ''}`} className="btn-ghost">Back to the competition</Link>
      </div>
    );
  }
  const { competition } = competitionState.data;
  const { open, closesAt, intro, questions } = competition.application;
  const submitted = application?.status === 'submitted';
  const locked = !open;

  async function save(submit: boolean, event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.put<{ application: CompetitionApplication }>(`/community/competitions/${competition.id}/application`, {
        ventureName,
        answers,
        submit,
      });
      setApplication(result.application);
      toast.success(submit && !submitted ? 'Application submitted. Good luck!' : result.application.status === 'submitted' ? 'Changes saved.' : 'Draft saved.');
      if (submit) window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Your application could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    try {
      const result = await api.post<{ application: CompetitionApplication }>(`/community/competitions/${competition.id}/application/withdraw`);
      setApplication(result.application);
      setConfirmWithdraw(false);
      toast.success('Application withdrawn.');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link to={`/competitions/${competition.id}`} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 hover:underline">
        <span aria-hidden="true">←</span>&nbsp;{competition.title}
      </Link>
      <div className="card space-y-5 p-4 sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Application</p>
          <h1 className="text-2xl font-bold text-navy-800">{competition.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            {application && <Chip tone={STATUS_CHIP[application.status].tone}>{STATUS_CHIP[application.status].label}</Chip>}
            {open && closesAt && <span>Applications close {formatDateTime(closesAt)}</span>}
            {!open && <span className="font-semibold">Applications are closed.</span>}
          </div>
          {submitted && open && (
            <p className="mt-2 text-sm text-slate-600">You can keep editing until applications close. Judges see your latest version.</p>
          )}
        </div>
        {intro && <p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{intro}</p>}

        {!open && !application ? (
          <p className="text-sm text-slate-500">This competition is not taking applications right now.</p>
        ) : (
          <form onSubmit={(e) => save(false, e)} className="space-y-5" noValidate>
            <Field label="Venture or team name" required>
              <TextInput value={ventureName} onChange={(e) => setVentureName(e.target.value)} maxLength={200} disabled={locked} />
            </Field>
            {questions.map((question) => (
              <AnswerField
                key={question.id}
                question={question}
                value={answers[question.id]}
                disabled={locked}
                onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
              />
            ))}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-urgent" role="alert">{error}</p>}
            {!locked && (
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {submitted && (
                  <button type="button" className="btn-quiet text-urgent sm:mr-auto" onClick={() => setConfirmWithdraw(true)} disabled={busy}>
                    Withdraw application
                  </button>
                )}
                {!submitted && (
                  <button type="submit" className="btn-secondary" disabled={busy}>Save draft</button>
                )}
                <button type="button" className="btn-primary" onClick={() => save(true)} disabled={busy}>
                  {busy ? 'Saving...' : submitted ? 'Save changes' : 'Submit application'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
      <ConfirmDialog
        open={confirmWithdraw}
        title="Withdraw application"
        message="Judges will no longer see it. You can submit again while applications are open."
        busy={busy}
        onConfirm={withdraw}
        onCancel={() => setConfirmWithdraw(false)}
      />
    </div>
  );
}
