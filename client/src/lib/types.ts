/** Wire types, mirroring the mappers in server/src/records.ts. */

export type ContactStatus = 'active' | 'past' | 'on_hold';
export type NoteType = 'email' | 'call' | 'meeting' | 'workshop' | 'referral' | 'other';
export type TaskStatus = 'open' | 'in_progress' | 'complete';
export type TaskDisplayStatus = TaskStatus | 'overdue';
export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskRecurrence = 'none' | 'weekly' | 'biweekly' | 'monthly';
export type ReminderOffset = 'one_day' | 'three_days' | 'on_date';
export type OrgType = 'startup' | 'established' | 'club' | 'nonprofit' | 'other';
export type OrgStatus = 'active' | 'inactive' | 'prospect';
export type EventType =
  | 'workshop'
  | 'speaker_series'
  | 'ideathon'
  | 'networking'
  | 'one_on_one'
  | 'other';
export type UserRole = 'owner' | 'editor' | 'viewer';

export interface OrganizationLink {
  id: string;
  name: string;
  role: string | null;
}

export interface ContactLink {
  id: string;
  name: string;
}

export interface NoteAttachment {
  id: string;
  name: string;
  size: number;
}

export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  howWeConnected: string | null;
  tags: string[];
  organizationId: string | null;
  organizationName: string | null;
  orgRole: string | null;
  organizations: OrganizationLink[];
  status: ContactStatus;
  isStudentFounder: boolean;
  dateAdded: string | null;
  updatedAt: string | null;
  createdBy: string | null;
  createdByName: string | null;
  lastEditedBy: string | null;
  lastInteractionAt: string | null;
  latestNoteSnippet: string | null;
  noteCount: number;
  openTaskCount: number;
  documentCount: number;
  /** Linked community account, if this contact signed up to the portal. */
  communityAccount: { userId: string; accountType: string; status: AccountStatus } | null;
}

export interface Note {
  id: string;
  contactId: string | null;
  contactName: string | null;
  contacts: ContactLink[];
  attachments: NoteAttachment[];
  noteType: NoteType;
  content: string;
  wordCount: number;
  tags: string[];
  source: 'manual' | 'event' | 'system';
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  createdByName: string | null;
}

export interface Task {
  id: string;
  title: string;
  dueDate: string;
  isOverdue: boolean;
  displayStatus: TaskDisplayStatus;
  contactId: string | null;
  contactName: string | null;
  assignedTo: string | null;
  assignedToName: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  reminderEnabled: boolean;
  reminderOffset: ReminderOffset;
  contextNotes: string | null;
  recurrence: TaskRecurrence;
  recurrenceParentId: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface Organization {
  id: string;
  name: string;
  orgType: OrgType;
  location: string | null;
  website: string | null;
  relationship: string | null;
  status: OrgStatus;
  contactCount: number;
  documentCount: number;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface CrmEvent {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string | null;
  eventType: EventType;
  location: string | null;
  description: string | null;
  followupNotes: string | null;
  communityVisible: boolean;
  communityDetails: string | null;
  communityRsvp: boolean;
  communityRsvpCount: number;
  communityAge21: boolean;
  communityRsvpPublic: boolean;
  communityGuestVisible: boolean;
  communityRsvpGuests: boolean;
  communityIcons: string[];
  communityQuestions: RegistrationQuestion[];
  communityNotifiedAt: string | null;
  attendeeCount: number;
  externalId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrmDocument {
  id: string;
  contactId: string | null;
  organizationId: string | null;
  noteId: string | null;
  fileName: string;
  fileSize: number;
  fileType: string;
  uploadedBy: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

export interface TeamMember {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  lastLoginAt: string | null;
  createdAt: string;
  openTaskCount: number;
  overdueTaskCount?: number;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** owner | editor | viewer are staff; 'member' is a community-only login. */
  role: UserRole | 'member';
  isStaff: boolean;
  /** Assigned as a judge on at least one competition. Only on /auth/me. */
  isJudge?: boolean;
}

export interface Paged {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export type ContactsResponse = Paged & { contacts: Contact[] };
export type NotesResponse = Paged & { notes: Note[] };
export type TasksResponse = Paged & {
  tasks: Task[];
  summary: { total: number; overdue: number; dueSoon: number; complete: number };
};
export type OrganizationsResponse = Paged & { organizations: Organization[] };

export interface DashboardResponse {
  stats: {
    activeContacts: number;
    totalContacts: number;
    tasksDueThisWeek: number;
    overdueTasks: number;
    upcomingEvents: number;
    teamMembers: number;
    organizations: number;
    nextEventAt: string | null;
    nextEventName: string | null;
  };
  overdueTasks: Task[];
  thisWeek: Task[];
  upcomingEvents: CrmEvent[];
  team: TeamMember[];
  activity: {
    type: 'note' | 'contact' | 'task';
    at: string;
    title: string;
    detail: string | null;
    contactId: string | null;
    entityId: string;
  }[];
  generatedAt: string;
}

export interface SearchResponse {
  query: string;
  contacts: Contact[];
  organizations: Organization[];
  notes: Note[];
  tasks: Task[];
  events: CrmEvent[];
}

export interface SettingsResponse {
  preferences: { emailDigest: 'off' | 'daily' | 'weekly'; reminderLeadDays: number; timezone: string };
  customer: { name: string; slug: string; createdAt: string | null };
  calendar: {
    configured: boolean;
    connected: boolean;
    accountEmail: string | null;
    lastSyncAt: string | null;
    syncStatus: string;
    errorMessage: string | null;
    eventsPulled: number;
    eventsPushed: number;
  };
  documents: {
    storageDriver: string;
    maxFileSizeMb: number;
    allowedExtensions: string[];
    downloadUrlTtlMinutes: number;
  };
  about: { version: string; databaseDriver: string; serverDate: string };
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  userName: string | null;
  metadata: string | null;
  ipAddress: string | null;
  createdAt: string;
}

/* -------------------------------------------------------- community portal -- */

export type AccountType = 'student' | 'mentor' | 'staff';
export type AccountStatus = 'pending' | 'active' | 'deactivated';

export interface InterestTag {
  slug: string;
  label: string;
  /** Featured topics show first; the rest are behind "See more". */
  featured?: boolean;
}

export type PostPermission = 'none' | 'approval' | 'direct';

/** The caller's own community record (private: includes email and resume). */
export interface CommunityState {
  userId: string;
  accountType: AccountType;
  status: AccountStatus;
  onboardingCompleted: boolean;
  emailVerified: boolean;
  email: string;
  pendingEmail: string | null;
  profile: {
    firstName: string;
    lastName: string;
    bio: string | null;
    linkedinUrl: string | null;
    photoUrl: string | null;
    major: string | null;
    graduationYear: number | null;
    roleTitle: string | null;
    company: string | null;
    schedulingUrl: string | null;
    schoolType: 'unh' | 'other' | null;
    schoolName: string | null;
    interests: InterestTag[];
    help: InterestTag[];
  };
  resume: { fileName: string; size: number; uploadedAt: string; public: boolean } | null;
  postPermission: PostPermission;
  canCreateGroups: boolean;
  notifications: { messages: boolean; mentions: boolean; announcements: boolean };
}

/** How a member appears to other members. Public fields only. */
export interface PublicMember {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  accountType: AccountType;
  bio: string | null;
  linkedinUrl: string | null;
  photoUrl: string | null;
  major: string | null;
  graduationYear: number | null;
  school: string | null;
  roleTitle: string | null;
  company: string | null;
  schedulingUrl: string | null;
  interests: InterestTag[];
  help: InterestTag[];
  hasPublicResume: boolean;
  available: boolean;
}

export type MembersResponse = Paged & { members: PublicMember[] };

export interface CommunityEvent {
  id: string;
  /** 'event' = a CRM event shown to the community; 'post' = an event post; 'deadline' = a competition deadline. */
  source: 'event' | 'post' | 'deadline';
  competitionId: string | null;
  name: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
}

export interface CommunityEventDetail {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  details: string | null;
  rsvpEnabled: boolean;
  rsvpCount: number;
  going: boolean;
  age21: boolean;
  attendeesPublic: boolean;
  guestVisible: boolean;
  guestRsvp: boolean;
  icons: string[];
  questions: RegistrationQuestion[];
}

export type QuestionType = 'yesno' | 'text' | 'choice' | 'checkboxes';

export interface RegistrationQuestion {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  options: string[];
}

export type RsvpAnswers = Record<string, string | string[]>;

export interface EventResponses {
  questions: RegistrationQuestion[];
  responses: {
    kind: 'member' | 'guest';
    name: string;
    type: string;
    email: string | null;
    over21: boolean;
    answers: RsvpAnswers;
    createdAt: string;
  }[];
}

export interface CompetitionDeadlineItem {
  id: string;
  label: string;
  dueAt: string;
  passed: boolean;
  competitionId: string;
  title: string;
  summary: string | null;
  prize: string | null;
}

/** One entry in the events feed. */
export type FeedItem =
  | { kind: 'post'; startsAt: string; post: FeedPost }
  | { kind: 'event'; startsAt: string; event: CommunityEventDetail }
  | { kind: 'deadline'; startsAt: string; deadline: CompetitionDeadlineItem };

export interface Attendee {
  id: string;
  name: string;
  accountType: string;
  photoUrl: string | null;
}

export interface GroupRef {
  id: string;
  slug: string;
  name: string;
  privacy: string;
}

export interface FeedPost {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  imageUrl: string | null;
  status: 'draft' | 'pending' | 'published' | 'rejected' | 'archived';
  publishedAt: string | null;
  updatedAt: string;
  reviewNote: string | null;
  author: {
    kind: 'member' | 'staff';
    id: string | null;
    name: string;
    accountType: string;
    photoUrl: string | null;
  };
  event: {
    startsAt: string;
    endsAt: string | null;
    location: string | null;
    rsvpEnabled: boolean;
    rsvpCount: number;
    going: boolean;
    age21: boolean;
    attendeesPublic: boolean;
    guestRsvp: boolean;
    icons: string[];
    questions: RegistrationQuestion[];
  } | null;
  audience: 'everyone' | 'groups';
  guestVisible: boolean;
  groups: GroupRef[];
  linkedEvent: { id: string; name: string; startsAt: string; endsAt: string | null; location: string | null } | null;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface PostComment {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  author: { id: string | null; name: string; accountType: string; photoUrl: string | null; isPostAuthor: boolean };
  canDelete: boolean;
  replies?: PostComment[];
}

export interface Recommendation {
  mentor: PublicMember;
  reason: string | null;
  sharedTags: InterestTag[];
}

export interface ConversationSummary {
  id: string;
  other: PublicMember | null;
  lastMessage: { body: string; mine: boolean } | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  mine: boolean;
  body: string;
  kind: 'text' | 'meeting_request';
  clientKey: string;
  createdAt: string;
}

export interface AdminPost {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  imageUrl: string | null;
  eventId: string | null;
  eventName: string | null;
  eventStartsAt: string | null;
  eventCommunityVisible: boolean;
  isEvent: boolean;
  eventDetails: {
    startsAt: string;
    endsAt: string | null;
    location: string | null;
    rsvpEnabled: boolean;
    age21: boolean;
    attendeesPublic: boolean;
    guestRsvp: boolean;
    icons: string[];
    questions: RegistrationQuestion[];
  } | null;
  audience: 'everyone' | 'groups';
  guestVisible: boolean;
  groups: { id: string; name: string }[];
  status: 'draft' | 'pending' | 'published' | 'rejected' | 'archived';
  deleted: boolean;
  publishedAt: string | null;
  authorKind: 'member' | 'staff';
  authorId: string | null;
  authorName: string | null;
  authorAccountType: string;
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  notifiedAt: string | null;
  likeCount: number;
  commentCount: number;
  rsvpCount: number;
  revisionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PostRevision {
  id: string;
  postId: string;
  action: 'edit' | 'delete' | 'restore' | 'approve' | 'reject';
  previous: { title: string; body: string; linkUrl: string | null; status: string; eventStartsAt: string | null; eventLocation: string | null };
  currentTitle: string | null;
  currentStatus: string | null;
  postDeleted: boolean;
  changedByName: string | null;
  createdAt: string;
}

export interface RemovedComment {
  id: string;
  postId: string;
  postTitle: string;
  body: string;
  authorName: string | null;
  removedByName: string | null;
  createdAt: string;
  removedAt: string;
}

export type LinkState = 'pending' | 'linked' | 'conflict' | 'unlinked' | 'not_applicable';

export interface AdminCommunityAccount {
  userId: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  accountType: AccountType;
  status: AccountStatus;
  onboardingCompleted: boolean;
  linkState: LinkState;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  emailDiffersFromContact: boolean;
  hasResume: boolean;
  resumeName: string | null;
  resumePublic: boolean;
  postPermissionOverride: PostPermission | null;
  postPermission: PostPermission;
  canCreateGroups: boolean;
  createdAt: string;
  activatedAt: string | null;
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  deactivatedByName: string | null;
  deactivationReason: string | null;
  profile: {
    bio: string | null;
    roleTitle: string | null;
    company: string | null;
    major: string | null;
    graduationYear: number | null;
    school: string | null;
    linkedinUrl: string | null;
    schedulingUrl: string | null;
  };
  interests?: InterestTag[];
  help?: InterestTag[];
}

export interface LinkCandidate {
  id: string;
  fullName: string;
  email: string;
  status: string;
  organizationName: string | null;
  createdAt: string;
  linkedToAnotherAccount: boolean;
}

/* ------------------------------------------------------------ v3 -- */

export interface CommunityGroup {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  privacy: 'public' | 'private';
  isDefault: boolean;
  archived: boolean;
  memberCount: number;
  postCount: number;
  pendingCount: number;
  membership: { role: 'member' | 'moderator'; status: 'active' | 'pending' } | null;
  canModerate: boolean;
  canRead: boolean;
  moderators?: { id: string; name: string }[];
}

export interface GroupMember {
  id: string;
  name: string;
  accountType: string;
  photoUrl: string | null;
  role: 'member' | 'moderator';
  requestedAt: string;
  joinedAt: string | null;
}

export interface Business {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  industry: string | null;
  website: string | null;
  location: string | null;
  hiring: boolean;
  hiringDetails: string | null;
  networking: boolean;
  lookingFor: string | null;
  logoUrl: string | null;
  photoCount: number;
  photos: { id: string; url: string; caption: string | null }[];
  owner: { id: string; name: string; accountType: string; photoUrl: string | null };
  canEdit: boolean;
  updatedAt: string;
}

export interface Competition {
  id: string;
  title: string;
  summary: string | null;
  description: string | null;
  prize: string | null;
  eligibility: string | null;
  linkUrl: string | null;
  imageUrl: string | null;
  status: 'draft' | 'published' | 'archived';
  publishedAt: string | null;
  deadlines: { id: string; label: string; dueAt: string; passed: boolean }[];
  nextDeadline: { id: string; label: string; dueAt: string } | null;
  updatedAt: string;
  application: {
    enabled: boolean;
    /** Taking applications right now: enabled, published and before the close date. */
    open: boolean;
    closesAt: string | null;
    intro: string | null;
    questions: RegistrationQuestion[];
  };
  /** Staff only. */
  rubric?: RubricCriterion[];
  applicationCount?: number;
  judgeCount?: number;
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string | null;
  maxScore: number;
}

export type Answers = Record<string, string | string[]>;

/** The business an application is made on behalf of. */
export interface ApplicationBusiness {
  id: string;
  name: string;
  tagline: string | null;
  industry: string | null;
  website: string | null;
  location: string | null;
  logoUrl: string | null;
}

export interface CompetitionApplication {
  id: string;
  /** The business's current name (or its name when last saved, if since removed). */
  ventureName: string;
  business: ApplicationBusiness | null;
  answers: Answers;
  status: 'draft' | 'submitted' | 'withdrawn';
  submittedAt: string | null;
  updatedAt: string;
}

export interface CompetitionJudge {
  id: string;
  email: string;
  name: string | null;
  /** Someone has signed in with this email (verified), so they can judge now. */
  hasAccount: boolean;
  inviteSentAt: string | null;
  scoredCount: number;
  createdAt: string;
}

export interface ScoreSummary {
  total: number;
  complete: boolean;
  scoredCount: number;
}

export interface JudgeScoreSheet extends ScoreSummary {
  judgeId: string;
  judgeName: string;
  scores: Record<string, number>;
  comment: string | null;
  updatedAt: string;
}

export interface ApplicationsReport {
  rubric: RubricCriterion[];
  questions: RegistrationQuestion[];
  judges: CompetitionJudge[];
  maxTotal: number;
  draftCount: number;
  applications: (CompetitionApplication & {
    applicant: { name: string; email: string };
    scores: JudgeScoreSheet[];
    completeCount: number;
    averageTotal: number | null;
    criterionAverages: Record<string, number | null>;
  })[];
}

export interface JudgingCompetition {
  id: string;
  title: string;
  summary: string | null;
  status: string;
  applicationsCloseAt: string | null;
  submittedCount: number;
  scoredCount: number;
  rubricReady: boolean;
}

export interface JudgingQueue {
  competition: { id: string; title: string; status: string; rubric: RubricCriterion[]; maxTotal: number };
  applications: {
    id: string;
    ventureName: string;
    business: ApplicationBusiness | null;
    applicantName: string;
    submittedAt: string;
    myScore: (ScoreSummary & { updatedAt: string }) | null;
  }[];
}

export interface JudgingApplication {
  competition: { id: string; title: string; rubric: RubricCriterion[]; maxTotal: number };
  questions: RegistrationQuestion[];
  application: CompetitionApplication & { applicantName: string };
  myScore: (ScoreSummary & { scores: Record<string, number>; comment: string | null; updatedAt: string }) | null;
}

export interface BlockedEmail {
  id: string;
  email: string;
  userId: string | null;
  name: string | null;
  accountType: string | null;
  reason: string | null;
  blockedByName: string | null;
  createdAt: string;
}

export interface PastOrganization {
  id: string;
  name: string;
  role: string | null;
  joinedAt: string | null;
  leftAt: string;
  organizationId: string | null;
}
