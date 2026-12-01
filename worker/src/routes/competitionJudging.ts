import { audit } from '../lib/audit.ts';
import { toCsv } from '../lib/csv.ts';
import { badRequest, conflict, forbidden, isUniqueViolation, jsonResponse, notFound, readJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { actionEmail, appBaseUrl, sendMail } from '../lib/mailer.ts';
import { nowIso } from '../lib/time.ts';
import { optionalString, requiredEmail, requiredString } from '../lib/validate.ts';
import { isStaffRole, requireActiveCommunityMember, requireEditor, requireSession, requireStaff } from '../middleware/auth.ts';
import type { AuthContext, Ctx, Router } from '../router.ts';
import { parseAnswers, readAnswers, readQuestions } from '../services/eventOptions.ts';
import { businessLogoUrl } from './businesses.ts';
import type { RubricCriterion } from './competitions.ts';
import { APPLICATION_ANSWER_MAX, applicationSettings, loadAny, readRubric } from './competitions.ts';

/**
 * Competition applications and judging.
 *
 *   * Applicants: active community members fill in a competition's application
 *     form in the portal. They can save a draft, submit, edit until
 *     applications close, and withdraw.
 *   * Judges: staff assign judges by EMAIL (they may not have an account yet).
 *     Whoever is signed in with that email -- verified, for a community
 *     account; staff accounts are created by an owner and trusted -- can read
 *     the submitted applications and score them against the rubric. Judges see
 *     only their own scores, never another judge's.
 *   * Staff see every application, every judge's scores and the averages, and
 *     can download it all as a spreadsheet.
 */

const MAX_JUDGES = 50;
const COMMENT_MAX = 5000;

type Row = Record<string, unknown>;

/* ------------------------------------------------------------ scoring -- */

type ScoreMap = Record<string, number>;

function readScores(value: unknown): ScoreMap {
  if (typeof value !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ScoreMap) : {};
  } catch {
    return {};
  }
}

/**
 * Totals a score sheet against the CURRENT rubric: criteria removed since are
 * ignored, and a sheet is complete only when every criterion has a score.
 */
function scoreSummary(rubric: RubricCriterion[], scores: ScoreMap) {
  let total = 0;
  let scored = 0;
  for (const criterion of rubric) {
    const value = scores[criterion.id];
    if (typeof value === 'number') {
      total += Math.min(Math.max(value, 0), criterion.maxScore);
      scored += 1;
    }
  }
  return { total, complete: rubric.length > 0 && scored === rubric.length, scoredCount: scored };
}

const maxTotal = (rubric: RubricCriterion[]) => rubric.reduce((sum, c) => sum + c.maxScore, 0);

function parseScores(rubric: RubricCriterion[], raw: unknown): ScoreMap {
  const given = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const scores: ScoreMap = {};
  for (const criterion of rubric) {
    const value = given[criterion.id];
    if (value === undefined || value === null || value === '') continue;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > criterion.maxScore || Math.round(number * 2) !== number * 2) {
      throw badRequest(`Score "${criterion.label}" from 0 to ${criterion.maxScore} (whole or half points).`, 'Scores');
    }
    scores[criterion.id] = number;
  }
  return scores;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/* -------------------------------------------------------- applications -- */

/**
 * The applicant's business, joined onto an application row as `a`. A business
 * deleted since keeps its stored name (venture_name) but loses its details.
 */
const BUSINESS_COLUMNS = `b.name AS business_name, b.tagline AS business_tagline, b.industry AS business_industry,
  b.website AS business_website, b.location AS business_location, b.logo_key AS business_logo_key`;
const BUSINESS_JOIN = `LEFT JOIN businesses b ON b.id = a.business_id AND b.deleted_at IS NULL`;

async function businessOf(ctx: Ctx, row: Row) {
  if (!row.business_id || !row.business_name) return null;
  const id = String(row.business_id);
  return {
    id,
    name: String(row.business_name),
    tagline: row.business_tagline ? String(row.business_tagline) : null,
    industry: row.business_industry ? String(row.business_industry) : null,
    website: row.business_website ? String(row.business_website) : null,
    location: row.business_location ? String(row.business_location) : null,
    logoUrl: await businessLogoUrl(ctx, id, row.business_logo_key),
  };
}

async function applicationOut(ctx: Ctx, row: Row) {
  const business = await businessOf(ctx, row);
  return {
    id: String(row.id),
    ventureName: business?.name ?? String(row.venture_name),
    business,
    answers: readAnswers(row.answers_json),
    status: String(row.status) as 'draft' | 'submitted' | 'withdrawn',
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    updatedAt: String(row.updated_at),
  };
}

/** The applicant's own, live business: the only kind they may apply with. */
async function ownBusiness(ctx: Ctx, userId: string, businessId: unknown) {
  if (typeof businessId !== 'string' || !businessId) return null;
  const business = await ctx.db.get<{ id: string; name: string }>(
    `SELECT id, name FROM businesses WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
    [businessId, userId],
  );
  if (!business) throw badRequest('Choose one of your own businesses from the community portal.', 'Business');
  return business;
}

/** A published competition a member may look at, with its application settings. */
async function loadForApplicant(ctx: Ctx, customerId: string, id: string) {
  const row = await ctx.db.get<Row>(
    `SELECT * FROM competitions WHERE id = ? AND customer_id = ? AND status = 'published' AND deleted_at IS NULL`,
    [id, customerId],
  );
  if (!row) throw notFound('That competition is not available.');
  const settings = applicationSettings(row);
  if (!settings.enabled) throw notFound('This competition does not take applications here.');
  return { row, settings };
}

async function ownApplication(ctx: Ctx, competitionId: string, userId: string) {
  return ctx.db.get<Row>(
    `SELECT a.*, ${BUSINESS_COLUMNS} FROM competition_applications a ${BUSINESS_JOIN} WHERE a.competition_id = ? AND a.user_id = ?`,
    [competitionId, userId],
  );
}

/** Display name of an applicant: their community profile, else the account name. */
const APPLICANT_NAME = `COALESCE(NULLIF(TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), ''), u.name, u.email)`;

/* -------------------------------------------------------------- judges -- */

const normaliseEmail = (email: string) => email.trim().toLowerCase();

/**
 * The signed-in person's email, if it can be trusted for a judge assignment:
 * any staff account, or a community account that has verified its email.
 */
async function trustedEmail(ctx: Ctx, auth: AuthContext): Promise<string | null> {
  const user = await ctx.db.get<{ email: string; email_verified_at: string | null; role: string }>(
    `SELECT email, email_verified_at, role FROM users WHERE id = ? AND deleted_at IS NULL`,
    [auth.userId],
  );
  if (!user) return null;
  if (!isStaffRole(user.role) && !user.email_verified_at) return null;
  return normaliseEmail(user.email);
}

/** Competitions the signed-in person judges (none if their email is unverified). */
export async function judgeAssignments(ctx: Ctx, auth: AuthContext) {
  const email = await trustedEmail(ctx, auth);
  if (!email) return [];
  return ctx.db.all<Row>(
    `SELECT j.id AS judge_id, c.*
       FROM competition_judges j JOIN competitions c ON c.id = j.competition_id
      WHERE j.customer_id = ? AND j.email = ? AND c.deleted_at IS NULL
      ORDER BY CASE c.status WHEN 'published' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, c.updated_at DESC`,
    [auth.customerId, email],
  );
}

async function requireJudge(ctx: Ctx, competitionId: string) {
  const auth = requireSession(ctx);
  const assignment = (await judgeAssignments(ctx, auth)).find((row) => row.id === competitionId);
  if (!assignment) throw forbidden('You are not a judge for this competition.');
  return { auth, competition: assignment, judgeId: String(assignment.judge_id) };
}

async function judgesOut(ctx: Ctx, competitionId: string) {
  const rows = await ctx.db.all<Row>(
    `SELECT j.*,
            (SELECT u.id FROM users u
              WHERE lower(u.email) = j.email AND u.deleted_at IS NULL AND u.customer_id = j.customer_id
                AND (u.email_verified_at IS NOT NULL OR u.role IN ('owner', 'editor', 'viewer'))
              LIMIT 1) AS user_id,
            (SELECT COUNT(*) FROM competition_scores s
               JOIN competition_applications a ON a.id = s.application_id AND a.status = 'submitted'
              WHERE s.judge_id = j.id) AS scored_count
       FROM competition_judges j WHERE j.competition_id = ? ORDER BY j.created_at ASC`,
    [competitionId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    email: String(row.email),
    name: row.name ? String(row.name) : null,
    hasAccount: !!row.user_id,
    inviteSentAt: row.invite_sent_at ? String(row.invite_sent_at) : null,
    scoredCount: Number(row.scored_count ?? 0),
    createdAt: String(row.created_at),
  }));
}

async function sendJudgeInvite(ctx: Ctx, competition: Row, judge: { id: string; email: string; name: string | null }) {
  const base = appBaseUrl(ctx);
  const sent = await sendMail(
    ctx,
    actionEmail({
      to: judge.email,
      subject: `You're invited to judge ${String(competition.title)}`,
      greeting: judge.name ? `Hi ${judge.name},` : 'Hello,',
      intro: `The UNH Entrepreneurship Center has asked you to judge "${String(competition.title)}". Sign in, or create a free account using this email address (${judge.email}), to read the applications and score them.`,
      actionLabel: 'Open judging',
      url: `${base}/judging`,
      outro: `Already have an account with a different email? Ask the ECenter to add that address instead. New here? Create your account at ${base}/signup.`,
    }),
  );
  if (sent) await ctx.db.run(`UPDATE competition_judges SET invite_sent_at = ? WHERE id = ?`, [nowIso(), judge.id]);
  return sent;
}

/* ---------------------------------------------- staff: all applications -- */

async function applicationsReport(ctx: Ctx, competition: Row) {
  const rubric = readRubric(competition.rubric_json);
  const questions = readQuestions(competition.application_questions);
  const judges = await judgesOut(ctx, String(competition.id));
  const judgeNames = new Map(judges.map((j) => [j.id, j.name ?? j.email]));
  const rows = await ctx.db.all<Row>(
    `SELECT a.*, ${APPLICANT_NAME} AS applicant_name, u.email AS applicant_email, ${BUSINESS_COLUMNS}
       FROM competition_applications a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN community_profiles p ON p.user_id = a.user_id
       ${BUSINESS_JOIN}
      WHERE a.competition_id = ? AND a.status = 'submitted'
      ORDER BY a.submitted_at ASC`,
    [String(competition.id)],
  );
  const scoreRows = await ctx.db.all<Row>(
    `SELECT s.* FROM competition_scores s WHERE s.competition_id = ?`,
    [String(competition.id)],
  );
  const draftCount = await ctx.db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM competition_applications WHERE competition_id = ? AND status = 'draft'`,
    [String(competition.id)],
  );

  const applications = await Promise.all(rows.map(async (row) => {
    const sheets = scoreRows
      .filter((s) => s.application_id === row.id && judgeNames.has(String(s.judge_id)))
      .map((s) => {
        const scores = readScores(s.scores_json);
        return {
          judgeId: String(s.judge_id),
          judgeName: judgeNames.get(String(s.judge_id))!,
          scores,
          comment: s.comment ? String(s.comment) : null,
          updatedAt: String(s.updated_at),
          ...scoreSummary(rubric, scores),
        };
      });
    const complete = sheets.filter((s) => s.complete);
    return {
      ...(await applicationOut(ctx, row)),
      applicant: { name: String(row.applicant_name), email: String(row.applicant_email) },
      scores: sheets,
      completeCount: complete.length,
      averageTotal: complete.length ? round2(complete.reduce((sum, s) => sum + s.total, 0) / complete.length) : null,
      criterionAverages: Object.fromEntries(
        rubric.map((c) => {
          const values = complete.map((s) => s.scores[c.id]).filter((v): v is number => typeof v === 'number');
          return [c.id, values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null];
        }),
      ),
    };
  }));
  // Highest average first; unscored applications last, in the order they came in.
  applications.sort((a, b) => (b.averageTotal ?? -1) - (a.averageTotal ?? -1));

  return { rubric, questions, judges, applications, maxTotal: maxTotal(rubric), draftCount: Number(draftCount?.n ?? 0) };
}

function answerText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.join('; ') : value ?? '';
}

export function register(router: Router): void {
  /* ----------------------------------------------------- applicants -- */

  router.get('/api/community/competitions/:id/application', async (ctx: Ctx) => {
    const { auth } = await requireActiveCommunityMember(ctx);
    const { row } = await loadForApplicant(ctx, auth.customerId, ctx.params.id!);
    const mine = await ownApplication(ctx, String(row.id), auth.userId);
    return jsonResponse({ application: mine ? await applicationOut(ctx, mine) : null });
  });

  router.put('/api/community/competitions/:id/application', async (ctx: Ctx) => {
    const { auth } = await requireActiveCommunityMember(ctx);
    const { row, settings } = await loadForApplicant(ctx, auth.customerId, ctx.params.id!);
    if (!settings.open) throw badRequest('Applications for this competition are closed.');
    const body = await readJson(ctx.req);
    const existing = await ownApplication(ctx, String(row.id), auth.userId);
    // Once submitted, an application stays submitted while it is edited (until it is withdrawn).
    const submit = body.submit === true || existing?.status === 'submitted';
    // Applications come from a business the applicant created in the portal.
    const business = await ownBusiness(ctx, auth.userId, body.businessId);
    if (submit && !business) throw badRequest('Choose the business you are applying with.', 'Business');
    const businessId = business?.id ?? null;
    const ventureName = business?.name ?? '';
    const answers = parseAnswers(settings.questions, body.answers, { answerMax: APPLICATION_ANSWER_MAX, allowMissing: !submit });
    const timestamp = nowIso();
    const status = submit ? 'submitted' : 'draft';
    const submittedAt = submit ? (existing?.status === 'submitted' ? String(existing.submitted_at) : timestamp) : null;

    let id: string;
    if (existing) {
      id = String(existing.id);
      await ctx.db.run(
        `UPDATE competition_applications SET business_id = ?, venture_name = ?, answers_json = ?, status = ?, submitted_at = ?, updated_at = ? WHERE id = ?`,
        [businessId, ventureName, answers, status, submittedAt, timestamp, id],
      );
    } else {
      id = newId();
      try {
        await ctx.db.run(
          `INSERT INTO competition_applications (id, competition_id, customer_id, user_id, business_id, venture_name, answers_json, status, submitted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, String(row.id), auth.customerId, auth.userId, businessId, ventureName, answers, status, submittedAt, timestamp, timestamp],
        );
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('You already have an application for this competition. Reload to see it.');
        throw error;
      }
    }
    if (submit && existing?.status !== 'submitted') {
      await audit(ctx.db, {
        customerId: auth.customerId,
        userId: auth.userId,
        action: 'competition.apply',
        entityType: 'competition',
        entityId: String(row.id),
        metadata: { title: String(row.title), ventureName, businessId },
        req: ctx.req,
      });
    }
    const saved = await ownApplication(ctx, String(row.id), auth.userId);
    return jsonResponse({ application: await applicationOut(ctx, saved!) });
  });

  router.post('/api/community/competitions/:id/application/withdraw', async (ctx: Ctx) => {
    const { auth } = await requireActiveCommunityMember(ctx);
    const { row, settings } = await loadForApplicant(ctx, auth.customerId, ctx.params.id!);
    const existing = await ownApplication(ctx, String(row.id), auth.userId);
    if (!existing || existing.status !== 'submitted') throw badRequest('There is no submitted application to withdraw.');
    if (!settings.open) throw badRequest('Applications have closed, so this one can no longer be withdrawn here. Contact the ECenter.');
    await ctx.db.run(`UPDATE competition_applications SET status = 'withdrawn', updated_at = ? WHERE id = ?`, [nowIso(), String(existing.id)]);
    const saved = await ownApplication(ctx, String(row.id), auth.userId);
    return jsonResponse({ application: await applicationOut(ctx, saved!) });
  });

  /* --------------------------------------------------------- judges -- */

  router.get('/api/judging/competitions', async (ctx: Ctx) => {
    const auth = requireSession(ctx);
    const assignments = await judgeAssignments(ctx, auth);
    const competitions = await Promise.all(
      assignments.map(async (row) => {
        const counts = await ctx.db.get<{ submitted: number; scored: number }>(
          `SELECT COUNT(*) AS submitted,
                  SUM(CASE WHEN EXISTS (SELECT 1 FROM competition_scores s WHERE s.application_id = a.id AND s.judge_id = ?) THEN 1 ELSE 0 END) AS scored
             FROM competition_applications a
            WHERE a.competition_id = ? AND a.status = 'submitted' AND a.user_id <> ?`,
          [String(row.judge_id), String(row.id), auth.userId],
        );
        return {
          id: String(row.id),
          title: String(row.title),
          summary: row.summary ? String(row.summary) : null,
          status: String(row.status),
          applicationsCloseAt: row.applications_close_at ? String(row.applications_close_at) : null,
          submittedCount: Number(counts?.submitted ?? 0),
          scoredCount: Number(counts?.scored ?? 0),
          rubricReady: readRubric(row.rubric_json).length > 0,
        };
      }),
    );
    return jsonResponse({ competitions });
  });

  router.get('/api/judging/competitions/:id', async (ctx: Ctx) => {
    const { auth, competition, judgeId } = await requireJudge(ctx, ctx.params.id!);
    const rubric = readRubric(competition.rubric_json);
    const rows = await ctx.db.all<Row>(
      `SELECT a.id, a.venture_name, a.submitted_at, a.business_id, ${APPLICANT_NAME} AS applicant_name,
              s.scores_json, s.updated_at AS scored_at, ${BUSINESS_COLUMNS}
         FROM competition_applications a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN community_profiles p ON p.user_id = a.user_id
         ${BUSINESS_JOIN}
         LEFT JOIN competition_scores s ON s.application_id = a.id AND s.judge_id = ?
        WHERE a.competition_id = ? AND a.status = 'submitted' AND a.user_id <> ?
        ORDER BY a.submitted_at ASC`,
      [judgeId, String(competition.id), auth.userId],
    );
    return jsonResponse({
      competition: {
        id: String(competition.id),
        title: String(competition.title),
        status: String(competition.status),
        rubric,
        maxTotal: maxTotal(rubric),
      },
      applications: await Promise.all(
        rows.map(async (row) => {
          const business = await businessOf(ctx, row);
          return {
            id: String(row.id),
            ventureName: business?.name ?? String(row.venture_name),
            business,
            applicantName: String(row.applicant_name),
            submittedAt: String(row.submitted_at),
            myScore: row.scores_json === null || row.scores_json === undefined
              ? null
              : { ...scoreSummary(rubric, readScores(row.scores_json)), updatedAt: String(row.scored_at) },
          };
        }),
      ),
    });
  });

  router.get('/api/judging/competitions/:id/applications/:applicationId', async (ctx: Ctx) => {
    const { auth, competition, judgeId } = await requireJudge(ctx, ctx.params.id!);
    const row = await ctx.db.get<Row>(
      `SELECT a.*, ${APPLICANT_NAME} AS applicant_name, ${BUSINESS_COLUMNS}
         FROM competition_applications a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN community_profiles p ON p.user_id = a.user_id
         ${BUSINESS_JOIN}
        WHERE a.id = ? AND a.competition_id = ? AND a.status = 'submitted' AND a.user_id <> ?`,
      [ctx.params.applicationId!, String(competition.id), auth.userId],
    );
    if (!row) throw notFound('That application is not available.');
    const rubric = readRubric(competition.rubric_json);
    const mine = await ctx.db.get<Row>(`SELECT * FROM competition_scores WHERE application_id = ? AND judge_id = ?`, [String(row.id), judgeId]);
    const scores = mine ? readScores(mine.scores_json) : {};
    return jsonResponse({
      competition: { id: String(competition.id), title: String(competition.title), rubric, maxTotal: maxTotal(rubric) },
      questions: readQuestions(competition.application_questions),
      application: { ...(await applicationOut(ctx, row)), applicantName: String(row.applicant_name) },
      myScore: mine
        ? { scores, comment: mine.comment ? String(mine.comment) : null, updatedAt: String(mine.updated_at), ...scoreSummary(rubric, scores) }
        : null,
    });
  });

  router.put('/api/judging/competitions/:id/applications/:applicationId/score', async (ctx: Ctx) => {
    const { auth, competition, judgeId } = await requireJudge(ctx, ctx.params.id!);
    const application = await ctx.db.get<Row>(
      `SELECT id FROM competition_applications WHERE id = ? AND competition_id = ? AND status = 'submitted' AND user_id <> ?`,
      [ctx.params.applicationId!, String(competition.id), auth.userId],
    );
    if (!application) throw notFound('That application is not available.');
    const rubric = readRubric(competition.rubric_json);
    if (!rubric.length) throw badRequest('This competition does not have a rubric yet. Check back once the ECenter adds one.');
    const body = await readJson(ctx.req);
    const scores = parseScores(rubric, body.scores);
    const comment = optionalString(body.comment, 'Comment', { max: COMMENT_MAX });
    const timestamp = nowIso();
    await ctx.db.run(
      `INSERT INTO competition_scores (id, competition_id, application_id, judge_id, user_id, scores_json, comment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (application_id, judge_id) DO UPDATE SET
         scores_json = excluded.scores_json, comment = excluded.comment, user_id = excluded.user_id, updated_at = excluded.updated_at`,
      [newId(), String(competition.id), String(application.id), judgeId, auth.userId, JSON.stringify(scores), comment, timestamp, timestamp],
    );
    return jsonResponse({ myScore: { scores, comment, updatedAt: timestamp, ...scoreSummary(rubric, scores) } });
  });

  /* ---------------------------------------------------------- admin -- */

  router.get('/api/admin/competitions/:id/judges', async (ctx: Ctx) => {
    const { customerId } = requireStaff(ctx);
    const competition = await loadAny(ctx, ctx.params.id!, customerId);
    return jsonResponse({ judges: await judgesOut(ctx, String(competition.id)) });
  });

  router.post('/api/admin/competitions/:id/judges', async (ctx: Ctx) => {
    const auth = requireEditor(ctx);
    const competition = await loadAny(ctx, ctx.params.id!, auth.customerId);
    const body = await readJson(ctx.req);
    const email = normaliseEmail(requiredEmail(body.email, 'Email'));
    const name = optionalString(body.name, 'Name', { max: 120 });
    const count = await ctx.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM competition_judges WHERE competition_id = ?`, [String(competition.id)]);
    if (Number(count?.n ?? 0) >= MAX_JUDGES) throw badRequest(`A competition can have up to ${MAX_JUDGES} judges.`, 'Email');
    const id = newId();
    try {
      await ctx.db.run(
        `INSERT INTO competition_judges (id, competition_id, customer_id, email, name, invited_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, String(competition.id), auth.customerId, email, name, auth.userId, nowIso()],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('That person is already a judge for this competition.', 'Email');
      throw error;
    }
    await audit(ctx.db, {
      customerId: auth.customerId,
      userId: auth.userId,
      action: 'competition.judge.add',
      entityType: 'competition',
      entityId: String(competition.id),
      metadata: { title: String(competition.title), email },
      req: ctx.req,
    });
    const inviteSent = body.sendInvite === false ? null : await sendJudgeInvite(ctx, competition, { id, email, name });
    const judges = await judgesOut(ctx, String(competition.id));
    return jsonResponse({ judge: judges.find((j) => j.id === id), judges, inviteSent }, { status: 201 });
  });

  router.post('/api/admin/competitions/:id/judges/:judgeId/invite', async (ctx: Ctx) => {
    const auth = requireEditor(ctx);
    const competition = await loadAny(ctx, ctx.params.id!, auth.customerId);
    const judge = await ctx.db.get<Row>(`SELECT * FROM competition_judges WHERE id = ? AND competition_id = ?`, [ctx.params.judgeId!, String(competition.id)]);
    if (!judge) throw notFound('That judge is no longer on this competition.');
    const sent = await sendJudgeInvite(ctx, competition, {
      id: String(judge.id),
      email: String(judge.email),
      name: judge.name ? String(judge.name) : null,
    });
    if (!sent) throw badRequest('The invitation email could not be sent. Check the email settings, or share the link yourself.');
    return jsonResponse({ judges: await judgesOut(ctx, String(competition.id)) });
  });

  router.delete('/api/admin/competitions/:id/judges/:judgeId', async (ctx: Ctx) => {
    const auth = requireEditor(ctx);
    const competition = await loadAny(ctx, ctx.params.id!, auth.customerId);
    const judge = await ctx.db.get<Row>(`SELECT * FROM competition_judges WHERE id = ? AND competition_id = ?`, [ctx.params.judgeId!, String(competition.id)]);
    if (!judge) throw notFound('That judge is no longer on this competition.');
    await ctx.db.batch([
      { sql: `DELETE FROM competition_scores WHERE judge_id = ?`, params: [String(judge.id)] },
      { sql: `DELETE FROM competition_judges WHERE id = ?`, params: [String(judge.id)] },
    ]);
    await audit(ctx.db, {
      customerId: auth.customerId,
      userId: auth.userId,
      action: 'competition.judge.remove',
      entityType: 'competition',
      entityId: String(competition.id),
      metadata: { title: String(competition.title), email: String(judge.email) },
      req: ctx.req,
    });
    return jsonResponse({ judges: await judgesOut(ctx, String(competition.id)) });
  });

  /** Every submitted application with each judge's scores. Add ?format=csv to download. */
  router.get('/api/admin/competitions/:id/applications', async (ctx: Ctx) => {
    const { customerId } = requireStaff(ctx);
    const competition = await loadAny(ctx, ctx.params.id!, customerId);
    const report = await applicationsReport(ctx, competition);
    if (ctx.query.get('format') !== 'csv') return jsonResponse(report);

    const { rubric, questions, judges, applications } = report;
    const rows: Row[] = applications.map((app, index) => {
      const byJudge = new Map(app.scores.map((s) => [s.judgeId, s]));
      return {
        rank: app.averageTotal === null ? '' : index + 1,
        venture: app.ventureName,
        applicant: app.applicant.name,
        email: app.applicant.email,
        submittedAt: app.submittedAt ?? '',
        average: app.averageTotal ?? '',
        judgesDone: app.completeCount,
        ...Object.fromEntries(rubric.map((c) => [`c:${c.id}`, app.criterionAverages[c.id] ?? ''])),
        ...Object.fromEntries(judges.map((j) => [`j:${j.id}`, byJudge.get(j.id)?.complete ? byJudge.get(j.id)!.total : ''])),
        ...Object.fromEntries(judges.map((j) => [`jc:${j.id}`, byJudge.get(j.id)?.comment ?? ''])),
        ...Object.fromEntries(questions.map((q) => [`q:${q.id}`, answerText(app.answers[q.id])])),
      };
    });
    const csv = toCsv<Row>(rows, [
      { key: 'rank', label: 'Rank' },
      { key: 'venture', label: 'Venture' },
      { key: 'applicant', label: 'Applicant' },
      { key: 'email', label: 'Applicant email' },
      { key: 'submittedAt', label: 'Submitted' },
      { key: 'average', label: `Average score (out of ${report.maxTotal})` },
      { key: 'judgesDone', label: 'Judges finished' },
      ...rubric.map((c) => ({ key: `c:${c.id}`, label: `Avg: ${c.label} (/${c.maxScore})` })),
      ...judges.map((j) => ({ key: `j:${j.id}`, label: `Total: ${j.name ?? j.email}` })),
      ...judges.map((j) => ({ key: `jc:${j.id}`, label: `Comment: ${j.name ?? j.email}` })),
      ...questions.map((q) => ({ key: `q:${q.id}`, label: q.label })),
    ]);
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
  });
}
