import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';

/**
 * Competition applications, rubrics and judges. Same harness as
 * community-v4.test.ts: the real Worker fetch handler over the node:sqlite D1
 * shim, with an in-memory mail binding.
 */

// @ts-expect-error -- plain JS dev shim, no type declarations.
import { createFakeD1 } from '../dev/fakeD1.mjs';
// @ts-expect-error -- plain JS dev shim, no type declarations.
import { createFakeR2 } from '../dev/fakeR2.mjs';
import { createD1Db } from '../src/db/d1.ts';
import worker from '../src/index.ts';
import { seedDemoData } from '../scripts/seed.ts';

const testDbPath = path.join(os.tmpdir(), `ecenter-competition-apps-test-${process.pid}.db`);
const uploadDir = path.join(os.tmpdir(), `ecenter-competition-apps-uploads-${process.pid}`);
fs.rmSync(testDbPath, { force: true });
fs.rmSync(uploadDir, { recursive: true, force: true });

interface SentMail {
  to: string;
  subject: string;
  text: string;
}
const outbox: SentMail[] = [];
const fakeD1 = createFakeD1(testDbPath);
const env = {
  DB: fakeD1,
  DOCS: createFakeR2(uploadDir),
  ASSETS: { fetch: async () => new Response('not used in tests', { status: 404 }) },
  EMAIL: {
    async send(message: SentMail) {
      outbox.push({ to: message.to, subject: message.subject, text: message.text });
      return { messageId: `test-${outbox.length}` };
    },
  },
  MAIL_FROM: 'noreply@example.test',
  DEFAULT_CUSTOMER_SLUG: 'unh-ecenter',
  DEFAULT_CUSTOMER_NAME: 'UNH Entrepreneurship Center',
  DOWNLOAD_URL_TTL_SECONDS: '900',
  UPLOAD_MAX_BYTES: '52428800',
  JWT_TTL_SECONDS: '43200',
  JWT_TTL_REMEMBER_SECONDS: '2592000',
  APP_URL: 'http://localhost:5173',
  JWT_SECRET: 'test-token-secret',
  ENCRYPTION_KEY: 'test-encryption-key',
};

let ownerToken = '';
let editorToken = '';
let ipCounter = 0;

async function api(method: string, routePath: string, body?: unknown, authToken: string | null = ownerToken) {
  const headers: Record<string, string> = { 'CF-Connecting-IP': `10.2.0.${(ipCounter++ % 250) + 1}` };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let payload: BodyInit | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await worker.fetch(new Request(`http://localhost${routePath}`, { method, headers, body: payload }), env as never);
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) as any };
  } catch {
    return { status: response.status, body: text as any };
  }
}

interface Member {
  token: string;
  userId: string;
  email: string;
}

async function signUp(accountType: 'student' | 'mentor', first: string, last: string, email: string) {
  const created = await api('POST', '/api/community/signup', { accountType, firstName: first, lastName: last, email, password: 'longpassword1' }, null);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return { token: created.body.token as string, userId: created.body.user.id as string, email };
}

async function verifyAndFinish(member: Member, accountType: 'student' | 'mentor', first: string, last: string) {
  const message = [...outbox].reverse().find((m) => m.to === member.email && m.text.includes('/verify-email?'))!;
  const token = /token=([a-f0-9]+)/.exec(message.text)![1]!;
  assert.equal((await api('POST', '/api/auth/verify-email', { token }, null)).status, 200);
  const profile = { firstName: first, lastName: last, ...(accountType === 'student' ? { graduationYear: 2028, schoolType: 'unh' } : {}) };
  assert.equal((await api('PUT', '/api/community/profile', profile, member.token)).status, 200);
  const done = await api('POST', '/api/community/onboarding/complete', undefined, member.token);
  assert.equal(done.body.community.status, 'active');
}

async function createMember(accountType: 'student' | 'mentor', first: string, last: string, email: string): Promise<Member> {
  const member = await signUp(accountType, first, last, email);
  await verifyAndFinish(member, accountType, first, last);
  return member;
}

const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

const QUESTIONS = [
  { id: 'problem', type: 'text', label: 'What problem are you solving?', required: true },
  { id: 'stage', type: 'choice', label: 'What stage are you at?', required: true, options: ['Idea', 'Prototype', 'Revenue'] },
  { id: 'extra', type: 'text', label: 'Anything else?', required: false },
];
const RUBRIC = [
  { id: 'problem', label: 'Problem', description: 'Is the problem real and painful?', maxScore: 10 },
  { id: 'team', label: 'Team', description: null, maxScore: 5 },
];
const GOOD_ANSWERS = { problem: 'Lost dorm keys', stage: 'Prototype' };
/** A complete, submitted application on behalf of a business. */
const good = (businessId: string) => ({ businessId, answers: GOOD_ANSWERS, submit: true });

let competitionId = '';
let student: Member;
let mentor: Member;
let outsider: Member;
let judge: Member;
let studentBiz = '';
let studentOtherBiz = '';
let mentorBiz = '';
let outsiderBiz = '';

async function createBusiness(member: Member, name: string) {
  const created = await api('POST', '/api/community/businesses', { name, tagline: `${name} tagline`, industry: 'Consumer' }, member.token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return created.body.business.id as string;
}

before(async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  fakeD1._raw.exec(fs.readFileSync(path.join(here, '..', 'src', 'db', 'schema.sql'), 'utf8'));
  await seedDemoData(createD1Db(fakeD1 as never), 'unh-ecenter', 'UNH Entrepreneurship Center');
  ownerToken = (await api('POST', '/api/auth/login', { email: 'lisa@unh.edu', password: 'test123' }, null)).body.token;
  editorToken = (await api('POST', '/api/auth/login', { email: 'bella@unh.edu', password: 'test123' }, null)).body.token;
  student = await createMember('student', 'Stella', 'Student', 'stella@example.org');
  mentor = await createMember('mentor', 'Manny', 'Mentor', 'manny@example.org');
  outsider = await createMember('student', 'Otis', 'Other', 'otis@example.org');
  studentBiz = await createBusiness(student, 'Wildcat Widgets');
  studentOtherBiz = await createBusiness(student, 'Second Venture');
  mentorBiz = await createBusiness(mentor, 'Mentor Co');
  outsiderBiz = await createBusiness(outsider, 'Draft Only');
});

after(() => {
  fakeD1._close();
  fs.rmSync(testDbPath, { force: true });
  fs.rmSync(uploadDir, { recursive: true, force: true });
});

describe('competition application setup', () => {
  it('refuses to turn applications on without questions, and validates the rubric', async () => {
    const base = { title: 'Pitch Off', deadlines: [{ label: 'Apply by', dueAt: inDays(20) }] };
    assert.equal((await api('POST', '/api/admin/competitions', { ...base, applicationEnabled: true, applicationQuestions: [] })).body.field, 'Application questions');
    const badRubric = await api('POST', '/api/admin/competitions', { ...base, rubric: [{ label: 'Team', maxScore: 0 }] });
    assert.equal(badRubric.status, 400);
    assert.equal(badRubric.body.field, 'Rubric');
  });

  it('creates a competition with an application form and rubric', async () => {
    const created = await api('POST', '/api/admin/competitions', {
      title: 'Holloway Prize',
      deadlines: [{ label: 'Applications due', dueAt: inDays(20) }],
      applicationEnabled: true,
      applicationIntro: 'Tell us about your venture.',
      applicationQuestions: QUESTIONS,
      rubric: RUBRIC,
      publish: true,
    }, editorToken);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    competitionId = created.body.competition.id;
    assert.equal(created.body.competition.application.open, true);
    assert.equal(created.body.competition.application.questions.length, 3);
    assert.deepEqual(created.body.competition.rubric.map((c: any) => c.id), ['problem', 'team']);
  });

  it('keeps the application and rubric when an older client saves without them', async () => {
    const saved = await api('PUT', `/api/admin/competitions/${competitionId}`, {
      title: 'Holloway Prize', deadlines: [{ label: 'Applications due', dueAt: inDays(20) }],
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.competition.application.enabled, true);
    assert.equal(saved.body.competition.rubric.length, 2);
  });

  it('shows members the form but never the rubric', async () => {
    const seen = await api('GET', `/api/community/competitions/${competitionId}`, undefined, student.token);
    assert.equal(seen.body.competition.application.open, true);
    assert.equal(seen.body.competition.application.intro, 'Tell us about your venture.');
    assert.equal(seen.body.competition.rubric, undefined);
  });
});

describe('applying', () => {
  it('saves an incomplete draft, but submitting needs every required answer', async () => {
    const draft = await api('PUT', `/api/community/competitions/${competitionId}/application`, { answers: { problem: 'Half an idea' } }, student.token);
    assert.equal(draft.status, 200, JSON.stringify(draft.body));
    assert.equal(draft.body.application.status, 'draft');
    assert.equal(draft.body.application.business, null);

    const missing = await api('PUT', `/api/community/competitions/${competitionId}/application`, { businessId: studentBiz, answers: { problem: 'x' }, submit: true }, student.token);
    assert.equal(missing.status, 400);
    assert.match(missing.body.error, /What stage are you at/);

    const badChoice = await api('PUT', `/api/community/competitions/${competitionId}/application`, { ...good(studentBiz), answers: { problem: 'x', stage: 'IPO' } }, student.token);
    assert.equal(badChoice.status, 400);
  });

  it('needs one of the applicant\'s own businesses to submit', async () => {
    const none = await api('PUT', `/api/community/competitions/${competitionId}/application`, { answers: GOOD_ANSWERS, submit: true }, student.token);
    assert.equal(none.status, 400);
    assert.equal(none.body.field, 'Business');

    const someoneElses = await api('PUT', `/api/community/competitions/${competitionId}/application`, good(mentorBiz), student.token);
    assert.equal(someoneElses.status, 400);
    assert.equal(someoneElses.body.field, 'Business');

    const missingBiz = await api('PUT', `/api/community/competitions/${competitionId}/application`, good('no-such-business'), student.token);
    assert.equal(missingBiz.status, 400);
  });

  it('submits with a business, then stays submitted while it is edited', async () => {
    const submitted = await api('PUT', `/api/community/competitions/${competitionId}/application`, good(studentBiz), student.token);
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    assert.equal(submitted.body.application.status, 'submitted');
    assert.equal(submitted.body.application.ventureName, 'Wildcat Widgets');
    assert.equal(submitted.body.application.business.id, studentBiz);
    assert.equal(submitted.body.application.business.tagline, 'Wildcat Widgets tagline');
    const firstSubmittedAt = submitted.body.application.submittedAt;

    const edited = await api('PUT', `/api/community/competitions/${competitionId}/application`, { businessId: studentBiz, answers: { ...GOOD_ANSWERS, extra: 'We have pilots' } }, student.token);
    assert.equal(edited.body.application.status, 'submitted');
    assert.equal(edited.body.application.submittedAt, firstSubmittedAt);
    assert.equal(edited.body.application.answers.extra, 'We have pilots');

    // Editing a submitted application still needs the business.
    assert.equal((await api('PUT', `/api/community/competitions/${competitionId}/application`, { answers: GOOD_ANSWERS }, student.token)).status, 400);

    // Switching to their other business is allowed; switch back for the rest of the suite.
    const switched = await api('PUT', `/api/community/competitions/${competitionId}/application`, good(studentOtherBiz), student.token);
    assert.equal(switched.body.application.ventureName, 'Second Venture');
    await api('PUT', `/api/community/competitions/${competitionId}/application`, { ...good(studentBiz), answers: { ...GOOD_ANSWERS, extra: 'We have pilots' } }, student.token);

    // A renamed business shows its new name.
    await api('PUT', `/api/community/businesses/${studentBiz}`, { name: 'Wildcat Widgets', tagline: 'Keys, found.', industry: 'Consumer' }, student.token);
    const again = await api('GET', `/api/community/competitions/${competitionId}/application`, undefined, student.token);
    assert.equal(again.body.application.ventureName, 'Wildcat Widgets');
    assert.equal(again.body.application.business.tagline, 'Keys, found.');
  });

  it('keeps staff from applying without a community identity', async () => {
    assert.equal((await api('PUT', `/api/community/competitions/${competitionId}/application`, good(studentBiz))).status, 403);
  });

  it('lets a second member apply and leaves a third as a draft', async () => {
    assert.equal((await api('PUT', `/api/community/competitions/${competitionId}/application`, good(mentorBiz), mentor.token)).body.application.status, 'submitted');
    assert.equal((await api('PUT', `/api/community/competitions/${competitionId}/application`, { businessId: outsiderBiz, answers: {} }, outsider.token)).body.application.status, 'draft');
  });
});

describe('judges', () => {
  it('invites a judge by email before they have an account', async () => {
    const added = await api('POST', `/api/admin/competitions/${competitionId}/judges`, { email: ' Judy@Example.org ', name: 'Judy Judge' }, editorToken);
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.equal(added.body.judge.email, 'judy@example.org');
    assert.equal(added.body.judge.hasAccount, false);
    assert.equal(added.body.inviteSent, true);
    const invite = outbox.find((m) => m.to === 'judy@example.org' && /judge/i.test(m.subject))!;
    assert.match(invite.text, /http:\/\/localhost:5173\/judging/);

    const duplicate = await api('POST', `/api/admin/competitions/${competitionId}/judges`, { email: 'judy@example.org' });
    assert.equal(duplicate.status, 409);
  });

  it('grants access only once the judge has verified that email', async () => {
    judge = await signUp('mentor', 'Judy', 'Judge', 'judy@example.org');
    assert.equal((await api('GET', '/api/auth/me', undefined, judge.token)).body.user.isJudge, false);
    assert.equal((await api('GET', `/api/judging/competitions/${competitionId}`, undefined, judge.token)).status, 403);

    await verifyAndFinish(judge, 'mentor', 'Judy', 'Judge');
    assert.equal((await api('GET', '/api/auth/me', undefined, judge.token)).body.user.isJudge, true);
    const list = await api('GET', '/api/judging/competitions', undefined, judge.token);
    assert.equal(list.body.competitions.length, 1);
    assert.equal(list.body.competitions[0].submittedCount, 2);
    assert.equal(list.body.competitions[0].scoredCount, 0);

    const judges = await api('GET', `/api/admin/competitions/${competitionId}/judges`);
    assert.equal(judges.body.judges[0].hasAccount, true);
  });

  it('keeps everyone else out of judging', async () => {
    assert.equal((await api('GET', '/api/auth/me', undefined, outsider.token)).body.user.isJudge, false);
    assert.equal((await api('GET', `/api/judging/competitions/${competitionId}`, undefined, outsider.token)).status, 403);
    assert.deepEqual((await api('GET', '/api/judging/competitions', undefined, outsider.token)).body.competitions, []);
    assert.equal((await api('GET', `/api/admin/competitions/${competitionId}/applications`, undefined, judge.token)).status, 403);
  });

  it('shows judges submitted applications only, without applicant emails', async () => {
    const view = await api('GET', `/api/judging/competitions/${competitionId}`, undefined, judge.token);
    assert.deepEqual(view.body.applications.map((a: any) => a.ventureName).sort(), ['Mentor Co', 'Wildcat Widgets']);
    assert.equal(view.body.competition.maxTotal, 15);
    const app = view.body.applications.find((a: any) => a.ventureName === 'Wildcat Widgets');
    assert.equal(app.applicantName, 'Stella Student');
    assert.equal(app.business.industry, 'Consumer');
    assert.equal(app.myScore, null);

    const detail = await api('GET', `/api/judging/competitions/${competitionId}/applications/${app.id}`, undefined, judge.token);
    assert.equal(detail.body.application.answers.problem, 'Lost dorm keys');
    assert.equal(detail.body.questions.length, 3);
    assert.ok(!JSON.stringify(detail.body).includes('stella@example.org'));
  });

  it('never shows a judge their own application', async () => {
    assert.equal((await api('POST', `/api/admin/competitions/${competitionId}/judges`, { email: 'manny@example.org', sendInvite: false })).body.inviteSent, null);
    const view = await api('GET', `/api/judging/competitions/${competitionId}`, undefined, mentor.token);
    assert.deepEqual(view.body.applications.map((a: any) => a.ventureName), ['Wildcat Widgets']);
    const ownId = (await api('GET', `/api/community/competitions/${competitionId}/application`, undefined, mentor.token)).body.application.id;
    assert.equal((await api('PUT', `/api/judging/competitions/${competitionId}/applications/${ownId}/score`, { scores: { problem: 10, team: 5 } }, mentor.token)).status, 404);
  });
});

describe('scoring', () => {
  let studentAppId = '';
  let mentorAppId = '';

  before(async () => {
    const view = await api('GET', `/api/judging/competitions/${competitionId}`, undefined, judge.token);
    studentAppId = view.body.applications.find((a: any) => a.ventureName === 'Wildcat Widgets').id;
    mentorAppId = view.body.applications.find((a: any) => a.ventureName === 'Mentor Co').id;
  });

  it('checks every score against the criterion maximum', async () => {
    const tooHigh = await api('PUT', `/api/judging/competitions/${competitionId}/applications/${studentAppId}/score`, { scores: { problem: 11 } }, judge.token);
    assert.equal(tooHigh.status, 400);
    assert.equal(tooHigh.body.field, 'Scores');
    assert.equal((await api('PUT', `/api/judging/competitions/${competitionId}/applications/${studentAppId}/score`, { scores: { problem: 2.3 } }, judge.token)).status, 400);
  });

  it('saves partial scores as incomplete, and full ones as complete', async () => {
    const partial = await api('PUT', `/api/judging/competitions/${competitionId}/applications/${studentAppId}/score`, { scores: { problem: 8 } }, judge.token);
    assert.equal(partial.status, 200, JSON.stringify(partial.body));
    assert.equal(partial.body.myScore.complete, false);

    const full = await api('PUT', `/api/judging/competitions/${competitionId}/applications/${studentAppId}/score`, { scores: { problem: 8, team: 4.5 }, comment: 'Strong team' }, judge.token);
    assert.equal(full.body.myScore.complete, true);
    assert.equal(full.body.myScore.total, 12.5);

    await api('PUT', `/api/judging/competitions/${competitionId}/applications/${mentorAppId}/score`, { scores: { problem: 5, team: 3 } }, judge.token);
    const list = await api('GET', '/api/judging/competitions', undefined, judge.token);
    assert.equal(list.body.competitions[0].scoredCount, 2);
  });

  it('lets a staff judge score too, and judges never see each other', async () => {
    await api('POST', `/api/admin/competitions/${competitionId}/judges`, { email: 'lisa@unh.edu', sendInvite: false });
    assert.equal((await api('PUT', `/api/judging/competitions/${competitionId}/applications/${studentAppId}/score`, { scores: { problem: 6, team: 5 } })).status, 200);
    const detail = await api('GET', `/api/judging/competitions/${competitionId}/applications/${studentAppId}`, undefined, judge.token);
    assert.equal(detail.body.myScore.total, 12.5);
    assert.ok(!JSON.stringify(detail.body).includes('"total":11'));
  });

  it('gives staff every score, averages and a ranked spreadsheet', async () => {
    const report = await api('GET', `/api/admin/competitions/${competitionId}/applications`);
    assert.equal(report.status, 200);
    assert.equal(report.body.maxTotal, 15);
    assert.equal(report.body.draftCount, 1);
    assert.deepEqual(report.body.applications.map((a: any) => a.ventureName), ['Wildcat Widgets', 'Mentor Co']);
    const top = report.body.applications[0];
    assert.equal(top.averageTotal, 11.75);
    assert.equal(top.completeCount, 2);
    assert.equal(top.criterionAverages.problem, 7);
    assert.equal(top.applicant.email, 'stella@example.org');
    assert.equal(top.scores.find((s: any) => s.judgeName === 'Judy Judge').comment, 'Strong team');

    const csv = await api('GET', `/api/admin/competitions/${competitionId}/applications?format=csv`);
    assert.equal(csv.status, 200);
    assert.match(csv.body, /Average score \(out of 15\)/);
    assert.match(csv.body, /Wildcat Widgets/);
    assert.match(csv.body, /Strong team/);

    const list = await api('GET', '/api/admin/competitions');
    const row = list.body.competitions.find((c: any) => c.id === competitionId);
    assert.equal(row.applicationCount, 2);
    assert.equal(row.judgeCount, 3);
  });

  it('removing a judge revokes access and drops their scores', async () => {
    const judges = (await api('GET', `/api/admin/competitions/${competitionId}/judges`)).body.judges;
    const judy = judges.find((j: any) => j.email === 'judy@example.org');
    assert.equal(judy.scoredCount, 2);
    assert.equal((await api('DELETE', `/api/admin/competitions/${competitionId}/judges/${judy.id}`, undefined, editorToken)).status, 200);
    assert.equal((await api('GET', `/api/judging/competitions/${competitionId}`, undefined, judge.token)).status, 403);
    const report = await api('GET', `/api/admin/competitions/${competitionId}/applications`);
    assert.equal(report.body.applications[0].completeCount, 1);
    assert.equal(report.body.applications.find((a: any) => a.ventureName === 'Wildcat Widgets').averageTotal, 11);
  });
});

describe('closing and withdrawing', () => {
  it('withdraws while open, and refuses changes after the close date', async () => {
    const withdrawn = await api('POST', `/api/community/competitions/${competitionId}/application/withdraw`, undefined, mentor.token);
    assert.equal(withdrawn.body.application.status, 'withdrawn');
    const report = await api('GET', `/api/admin/competitions/${competitionId}/applications`);
    assert.deepEqual(report.body.applications.map((a: any) => a.ventureName), ['Wildcat Widgets']);

    await api('PUT', `/api/admin/competitions/${competitionId}`, {
      title: 'Holloway Prize', deadlines: [], applicationsCloseAt: new Date(Date.now() - 60000).toISOString(),
    });
    const seen = await api('GET', `/api/community/competitions/${competitionId}`, undefined, student.token);
    assert.equal(seen.body.competition.application.open, false);
    const late = await api('PUT', `/api/community/competitions/${competitionId}/application`, good(outsiderBiz), outsider.token);
    assert.equal(late.status, 400);
    assert.match(late.body.error, /closed/);
  });
});
