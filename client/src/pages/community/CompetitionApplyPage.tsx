import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BusinessBadge, CompetitionBanner, CountdownChip } from '../../components/competition.tsx';
import { ConfirmDialog } from '../../components/overlays.tsx';
import { RichText } from '../../components/richText.tsx';
import { Checkbox, Chip, ErrorBlock, LoadingBlock, Spinner, TextArea } from '../../components/ui.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useApi } from '../../lib/hooks.ts';
import type { Answers, ApplicationBusiness, Business, Competition, CompetitionApplication, RegistrationQuestion } from '../../lib/types.ts';
import { useToast } from '../../state/ToastContext.tsx';
import { BusinessEditor } from './BusinessesPage.tsx';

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

/**
 * Choose which of your businesses you are applying with. Applications are
 * always made by a business listed in the community portal.
 */
function BusinessPicker({
  businesses,
  loading,
  current,
  value,
  onChange,
  onAdd,
  disabled,
  error,
}: {
  businesses: Business[];
  loading: boolean;
  /** The business on the saved application, shown even if it is no longer listed. */
  current: ApplicationBusiness | null;
  value: string | null;
  onChange: (id: string) => void;
  onAdd: () => void;
  disabled: boolean;
  error: string | null;
}) {
  const options: ApplicationBusiness[] = businesses.map((b) => ({
    id: b.id,
    name: b.name,
    tagline: b.tagline,
    industry: b.industry,
    website: b.website,
    location: b.location,
    logoUrl: b.logoUrl,
  }));
  if (current && !options.some((o) => o.id === current.id)) options.unshift(current);

  return (
    <fieldset>
      <legend className="label">
        Applying with<span className="ml-0.5 text-urgent">*</span>
      </legend>
      <p className="-mt-0.5 mb-2 text-xs text-slate-500">
        Applications come from a business you've listed in the community. Judges see its name, logo and tagline.
      </p>
      {loading && <Spinner label="Loading your businesses" />}
      {!loading && options.length === 0 && (
        <div className="rounded-xl border-2 border-dashed border-slate-300 p-5 text-center">
          <p className="font-semibold text-navy-800">You haven't listed a business yet</p>
          <p className="mt-1 text-sm text-slate-500">Add your business to the community first. It only takes a minute, and you'll come right back here.</p>
          {!disabled && (
            <button type="button" className="btn-primary mt-3" onClick={onAdd}>+ Add your business</button>
          )}
        </div>
      )}
      {options.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Business">
          {options.map((option) => {
            const selected = value === option.id;
            return (
              <label
                key={option.id}
                className={`relative flex cursor-pointer items-center rounded-xl border-2 p-3 transition ${
                  selected ? 'border-teal bg-teal-50/60 shadow-sm' : 'border-slate-200 hover:border-teal-200'
                } ${disabled ? 'cursor-not-allowed opacity-70' : ''}`}
              >
                <input type="radio" name="business" className="sr-only" checked={selected} disabled={disabled} onChange={() => onChange(option.id)} />
                <BusinessBadge business={option} />
                {selected && (
                  <svg viewBox="0 0 20 20" className="absolute right-2 top-2 h-5 w-5 text-teal" fill="currentColor" aria-hidden="true">
                    <path d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.7-9.3-4.2 4.2a1 1 0 0 1-1.4 0L6.3 11a1 1 0 1 1 1.4-1.4l1.1 1.1 3.5-3.5a1 1 0 0 1 1.4 1.4Z" />
                  </svg>
                )}
              </label>
            );
          })}
          {!disabled && businesses.length < 5 && (
            <button
              type="button"
              onClick={onAdd}
              className="flex min-h-[72px] items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-3 text-sm font-semibold text-slate-600 hover:border-teal-200 hover:text-teal-700"
            >
              + Add another business
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-1.5 text-sm font-semibold text-urgent" role="alert">{error}</p>}
    </fieldset>
  );
}

/** /competitions/:id/apply -- a member's application to one competition. */
export function CompetitionApplyPage() {
  const { id } = useParams();
  const toast = useToast();
  const competitionState = useApi<{ competition: Competition }>(id ? `/community/competitions/${id}` : null);
  const applicationState = useApi<{ application: CompetitionApplication | null }>(id ? `/community/competitions/${id}/application` : null);
  const businessesState = useApi<{ businesses: Business[] }>('/community/businesses?owner=me&limit=20');
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [application, setApplication] = useState<CompetitionApplication | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [addingBusiness, setAddingBusiness] = useState(false);
  const myBusinesses = businessesState.data?.businesses ?? [];

  useEffect(() => {
    const loaded = applicationState.data?.application ?? null;
    setApplication(loaded);
    if (loaded) {
      setBusinessId(loaded.business?.id ?? null);
      setAnswers(loaded.answers);
    }
  }, [applicationState.data]);

  // With exactly one business and nothing chosen yet, choose it.
  useEffect(() => {
    if (!businessId && myBusinesses.length === 1 && !applicationState.data?.application?.business) setBusinessId(myBusinesses[0]!.id);
  }, [myBusinesses, businessId, applicationState.data]);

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
        businessId,
        answers,
        submit,
      });
      setApplication(result.application);
      toast.success(submit && !submitted ? 'Application submitted. Good luck!' : result.application.status === 'submitted' ? 'Changes saved.' : 'Draft saved.');
      if (submit) window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) {
      setError(caught instanceof ApiError ? { message: caught.message, field: caught.field } : { message: 'Your application could not be saved.' });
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
      <div className="card overflow-hidden">
        <CompetitionBanner id={competition.id} imageUrl={competition.imageUrl} className="h-36 sm:h-44">
          <div className="absolute inset-0 bg-gradient-to-t from-navy-900/85 to-navy-900/10" aria-hidden="true" />
          <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">Application</p>
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{competition.title}</h1>
          </div>
        </CompetitionBanner>
      <div className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          {application && <Chip tone={STATUS_CHIP[application.status].tone}>{STATUS_CHIP[application.status].label}</Chip>}
          {open && closesAt && <CountdownChip iso={closesAt} />}
          {open && closesAt && <span>Closes {formatDateTime(closesAt)}</span>}
          {!open && <span className="font-semibold">Applications are closed.</span>}
          {submitted && open && (
            <p className="w-full text-sm text-slate-600">You can keep editing until applications close. Judges see your latest version.</p>
          )}
        </div>
        {intro && (
          <div className="rounded-xl border border-teal-100 bg-teal-50/60 p-4">
            <RichText text={intro} className="text-sm" />
          </div>
        )}

        {!open && !application ? (
          <p className="text-sm text-slate-500">This competition is not taking applications right now.</p>
        ) : (
          <form onSubmit={(e) => save(false, e)} className="space-y-6" noValidate>
            <BusinessPicker
              businesses={myBusinesses}
              loading={businessesState.loading && !businessesState.data}
              current={application?.business ?? null}
              value={businessId}
              onChange={setBusinessId}
              onAdd={() => setAddingBusiness(true)}
              disabled={locked}
              error={error?.field === 'Business' ? error.message : null}
            />
            {questions.length > 0 && <hr className="border-slate-100" />}
            {questions.map((question) => (
              <AnswerField
                key={question.id}
                question={question}
                value={answers[question.id]}
                disabled={locked}
                onChange={(value) => setAnswers((current) => ({ ...current, [question.id]: value }))}
              />
            ))}
            {error && error.field !== 'Business' && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-urgent" role="alert">{error.message}</p>
            )}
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
      </div>
      {addingBusiness && (
        <BusinessEditor
          business={null}
          onClose={() => setAddingBusiness(false)}
          onSaved={(saved) => {
            setAddingBusiness(false);
            setBusinessId(saved.id);
            businessesState.reload();
            toast.success(`${saved.name} is listed in the community. It's selected for this application.`);
          }}
        />
      )}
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
