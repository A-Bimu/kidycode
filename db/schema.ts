import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const learnerProfiles = sqliteTable(
  "learner_profiles",
  {
    id: text("id").primaryKey(),
    accessHash: text("access_hash").notNull(),
    nickname: text("nickname").notNull(),
    age: integer("age").notNull(),
    theme: text("theme").notNull(),
    courseId: text("course_id").notNull().default("ages-10-12"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (table) => [uniqueIndex("learner_profiles_access_hash_unique").on(table.accessHash)],
);

export const learnerEnrolments = sqliteTable("learner_enrolments", {
  admissionSerial: integer("admission_serial").primaryKey({ autoIncrement: true }),
  learnerId: text("learner_id").notNull().references(() => learnerProfiles.id, { onDelete: "cascade" }).unique(),
  requestKey: text("request_key").notNull().unique(),
  signInDigest: text("sign_in_digest").notNull().unique(),
});

export const courseProgress = sqliteTable(
  "course_progress",
  {
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    status: text("status").notNull().default("started"),
    questionCorrect: integer("question_correct", { mode: "boolean" }).notNull().default(false),
    reflection: text("reflection").notNull().default(""),
    workspaceJson: text("workspace_json").notNull().default("{}"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.learnerId, table.lessonId] }),
    index("course_progress_learner_updated_idx").on(table.learnerId, table.updatedAt),
  ],
);

export const projectCheckpoints = sqliteTable(
  "project_checkpoints",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    stageId: text("stage_id").notNull(),
    version: integer("version").notNull(),
    projectJson: text("project_json").notNull(),
    reflection: text("reflection").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("project_checkpoints_learner_stage_idx").on(table.learnerId, table.stageId, table.createdAt)],
);

export const examAttempts = sqliteTable(
  "exam_attempts",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
    total: integer("total").notNull(),
    answersJson: text("answers_json").notNull(),
    practicalJson: text("practical_json").notNull(),
    passed: integer("passed", { mode: "boolean" }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("exam_attempts_learner_created_idx").on(table.learnerId, table.createdAt)],
);

/* Adaptive tutor evidence. One row per learner and lesson, holding only counts,
 * requirement labels and timestamps. Learner code is never stored here. */
export const lessonEvidence = sqliteTable(
  "lesson_evidence",
  {
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    attempts: integer("attempts").notNull().default(0),
    successfulChecks: integer("successful_checks").notNull().default(0),
    hintsRequested: integer("hints_requested").notNull().default(0),
    mastery: integer("mastery").notNull().default(0),
    struggleJson: text("struggle_json").notNull().default("[]"),
    independentCorrections: integer("independent_corrections").notNull().default(0),
    lastInterventionLevel: integer("last_intervention_level").notNull().default(0),
    interventionPending: integer("intervention_pending", { mode: "boolean" }).notNull().default(false),
    codePassedAt: text("code_passed_at"),
    quickCheckPassedAt: text("quick_check_passed_at"),
    bestQuizScore: integer("best_quiz_score").notNull().default(0),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull(),
    lastActivityAt: text("last_activity_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.learnerId, table.lessonId] }),
    index("lesson_evidence_learner_activity_idx").on(table.learnerId, table.lastActivityAt),
  ],
);

/* A guardian is identified by the platform identity headers, never by anything
 * the browser sends in a body. Only the fields needed to recognise a guardian
 * again are kept here. */
export const guardianAccounts = sqliteTable(
  "guardian_accounts",
  {
    id: text("id").primaryKey(),
    platformUserId: text("platform_user_id").notNull(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    createdAt: text("created_at").notNull(),
    lastSignInAt: text("last_sign_in_at").notNull(),
    failedClaimAttempts: integer("failed_claim_attempts").notNull().default(0),
    lastClaimAttemptAt: text("last_claim_attempt_at"),
  },
  (table) => [uniqueIndex("guardian_accounts_platform_user_unique").on(table.platformUserId)],
);

/* One row per guardian and learner pair, including revoked pairs, so a revoke
 * keeps its history and a later reconnect updates the same row. */
export const guardianLinks = sqliteTable(
  "guardian_links",
  {
    id: text("id").primaryKey(),
    linkRef: text("link_ref").notNull(),
    guardianId: text("guardian_id")
      .notNull()
      .references(() => guardianAccounts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    initiatedBy: text("initiated_by").notNull().default("learner"),
    connectedAt: text("connected_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (table) => [
    uniqueIndex("guardian_links_pair_unique").on(table.guardianId, table.learnerId),
    uniqueIndex("guardian_links_ref_unique").on(table.linkRef),
    index("guardian_links_learner_idx").on(table.learnerId, table.status),
  ],
);

/* A one-time code a learner shows to a grown-up. Only the digest is stored, and
 * the row is removed with the learner it belongs to. */
export const guardianConnectCodes = sqliteTable(
  "guardian_connect_codes",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    codeDigest: text("code_digest").notNull(),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at"),
    usedByGuardianId: text("used_by_guardian_id").references(() => guardianAccounts.id, { onDelete: "set null" }),
    invalidatedAt: text("invalidated_at"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
  },
  (table) => [
    uniqueIndex("guardian_connect_codes_digest_unique").on(table.codeDigest),
    index("guardian_connect_codes_learner_idx").on(table.learnerId, table.expiresAt),
  ],
);

/* A one-time code that moves a learner profile to another device. Only the
 * digest is stored, and the row is removed with the learner it belongs to. */
export const learnerTransferCodes = sqliteTable(
  "learner_transfer_codes",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    codeDigest: text("code_digest").notNull(),
    createdBy: text("created_by").notNull().default("learner"),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at"),
    usedByDevice: text("used_by_device"),
    appliedAt: text("applied_at"),
    invalidatedAt: text("invalidated_at"),
    failedAttempts: integer("failed_attempts").notNull().default(0),
  },
  (table) => [
    uniqueIndex("learner_transfer_codes_digest_unique").on(table.codeDigest),
    index("learner_transfer_codes_learner_idx").on(table.learnerId, table.expiresAt),
  ],
);

/* A coarse bound on how often one source may try a transfer code. Guesses that
 * match no digest cannot be attributed to a learner, so they are counted here
 * instead, keyed by the hashed source address. */
export const transferClaimLimits = sqliteTable("transfer_claim_limits", {
  scope: text("scope").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  windowAt: text("window_at"),
});

/* A durable record of weak concepts that outlives the lesson where they were
 * first missed, so the tutor can come back to them later. Only requirement
 * labels, concept keys and counts are stored, never learner code. */
export const conceptReview = sqliteTable(
  "concept_review",
  {
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    concept: text("concept").notNull(),
    label: text("label").notNull(),
    lessonId: text("lesson_id").notNull(),
    timesFailed: integer("times_failed").notNull().default(1),
    timesRecovered: integer("times_recovered").notNull().default(0),
    reviewStreak: integer("review_streak").notNull().default(0),
    due: integer("due", { mode: "boolean" }).notNull().default(true),
    firstFailedAt: text("first_failed_at").notNull(),
    lastFailedAt: text("last_failed_at").notNull(),
    lastReviewedAt: text("last_reviewed_at"),
  },
  (table) => [
    primaryKey({ columns: [table.learnerId, table.concept] }),
    index("concept_review_due_idx").on(table.learnerId, table.due, table.lastFailedAt),
  ],
);

/* One row per piece of support given, so a learner's independence can be judged
 * from real evidence. Requirement labels are stored, never learner code. */
export const tutorInterventions = sqliteTable(
  "tutor_interventions",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").notNull(),
    level: integer("level").notNull(),
    focus: text("focus").notNull(),
    requirementJson: text("requirement_json").notNull().default("[]"),
    source: text("source").notNull().default("check"),
    resolvedIndependently: integer("resolved_independently", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("tutor_interventions_learner_lesson_idx").on(table.learnerId, table.lessonId, table.createdAt),
  ],
);

/* ---------------------------------------------------------------------------------
 * Assessment V2.
 *
 * One shared engine, four courses of content. Every row here belongs to exactly one
 * learner and is removed with that learner. The server grades every item from the
 * content definition; no mark, form, course identity or pass status is ever accepted
 * from the client.
 * ------------------------------------------------------------------------------- */

/* One row per assessment attempt. The row is created when the learner opens the
 * assessment, which is not the same as submitting it: autosave writes the draft on
 * this row and never creates a second one. Submission is a conditional update, so a
 * repeated or concurrent request cannot award the marks twice. */
export const assessmentAttempts = sqliteTable(
  "assessment_attempts",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    courseId: text("course_id").notNull(),
    kind: text("kind").notNull(),
    moduleId: text("module_id"),
    formId: text("form_id").notNull(),
    contentVersion: text("content_version").notNull(),
    status: text("status").notNull().default("in_progress"),
    stage: text("stage").notNull().default("knowledge"),
    draftJson: text("draft_json").notNull().default("{}"),
    answersJson: text("answers_json").notNull().default("[]"),
    codeJson: text("code_json").notNull().default("{}"),
    knowledgeAwarded: integer("knowledge_awarded").notNull().default(0),
    knowledgeTotal: integer("knowledge_total").notNull().default(0),
    practicalAwarded: integer("practical_awarded").notNull().default(0),
    practicalTotal: integer("practical_total").notNull().default(0),
    debugAwarded: integer("debug_awarded").notNull().default(0),
    debugTotal: integer("debug_total").notNull().default(0),
    buildAwarded: integer("build_awarded").notNull().default(0),
    buildTotal: integer("build_total").notNull().default(0),
    totalAwarded: integer("total_awarded").notNull().default(0),
    totalAvailable: integer("total_available").notNull().default(0),
    mandatoryPassed: integer("mandatory_passed", { mode: "boolean" }).notNull().default(false),
    needsVerification: integer("needs_verification", { mode: "boolean" }).notNull().default(false),
    defencePassed: integer("defence_passed", { mode: "boolean" }).notNull().default(false),
    outcome: text("outcome"),
    startedAt: text("started_at").notNull(),
    savedAt: text("saved_at"),
    submittedAt: text("submitted_at"),
  },
  (table) => [
    index("assessment_attempts_learner_created_idx").on(table.learnerId, table.startedAt),
    index("assessment_attempts_learner_form_idx").on(table.learnerId, table.kind, table.formId),
    index("assessment_attempts_learner_scope_idx").on(table.learnerId, table.courseId, table.kind, table.moduleId),
  ],
);

/* One row per graded item, and one per marked requirement inside a practical or build
 * task. The composite key makes grading idempotent: a repeat submit cannot double a
 * mark, and the stored item id and content version keep an old result readable after a
 * later content edit. */
export const assessmentItemResults = sqliteTable(
  "assessment_item_results",
  {
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    requirementId: text("requirement_id").notNull().default(""),
    formId: text("form_id").notNull(),
    contentVersion: text("content_version").notNull(),
    itemType: text("item_type").notNull(),
    concept: text("concept").notNull().default(""),
    status: text("status").notNull(),
    awarded: integer("awarded").notNull().default(0),
    available: integer("available").notNull().default(0),
    mandatory: text("mandatory"),
    detail: text("detail").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.attemptId, table.itemId, table.requirementId] }),
    index("assessment_item_results_learner_concept_idx").on(table.learnerId, table.concept),
  ],
);

/* The independent-understanding check. Three reviewed parts: explain in the learner's
 * own words, predict the result of a change, and make a small live change that a fresh
 * deterministic test verifies. No detector, no camera, no keystroke or clipboard
 * capture. */
export const assessmentDefence = sqliteTable(
  "assessment_defence",
  {
    attemptId: text("attempt_id")
      .primaryKey()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    courseId: text("course_id").notNull(),
    templateId: text("template_id").notNull(),
    explainItemId: text("explain_item_id").notNull(),
    predictItemId: text("predict_item_id").notNull(),
    predictExpected: text("predict_expected").notNull(),
    changeItemId: text("change_item_id").notNull(),
    changePrompt: text("change_prompt").notNull(),
    explainResponse: text("explain_response").notNull().default(""),
    predictResponse: text("predict_response").notNull().default(""),
    changeCodeJson: text("change_code_json").notNull().default("{}"),
    predictCorrect: integer("predict_correct", { mode: "boolean" }).notNull().default(false),
    changeStatus: text("change_status").notNull().default("pending"),
    status: text("status").notNull().default("pending"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("assessment_defence_learner_idx").on(table.learnerId, table.courseId)],
);

/* Coarse integrity signals, disclosed before the assessment begins. Counts and times
 * only: never clipboard contents, never unrelated keystrokes, never a judgement. A
 * signal may add or vary a defence task and can never reduce a mark or fail a learner. */
export const assessmentSignals = sqliteTable(
  "assessment_signals",
  {
    attemptId: text("attempt_id")
      .primaryKey()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    visibilityChanges: integer("visibility_changes").notNull().default(0),
    pasteEvents: integer("paste_events").notNull().default(0),
    largestPasteChars: integer("largest_paste_chars").notNull().default(0),
    saveCount: integer("save_count").notNull().default(0),
    firstSavedAt: text("first_saved_at"),
    lastSavedAt: text("last_saved_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("assessment_signals_learner_idx").on(table.learnerId)],
);

/* One private credential per learner and course, written once and only when
 * eligibility genuinely holds. The unique pair makes issue idempotent. */
export const assessmentCredentials = sqliteTable(
  "assessment_credentials",
  {
    id: text("id").primaryKey(),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    courseId: text("course_id").notNull(),
    level: text("level").notNull(),
    certificateName: text("certificate_name").notNull(),
    projectTitle: text("project_title").notNull().default(""),
    skillsJson: text("skills_json").notNull().default("[]"),
    attemptId: text("attempt_id")
      .notNull()
      .references(() => assessmentAttempts.id, { onDelete: "cascade" }),
    issuedAt: text("issued_at").notNull(),
  },
  (table) => [uniqueIndex("assessment_credentials_learner_course_unique").on(table.learnerId, table.courseId)],
);

/* The recovery queue and its readiness gate, built from the real rubric results of the
 * attempt the learner just finished. Readiness is a guide, not a lock: unlimited
 * retakes with no artificial waiting period. */
export const assessmentRevisionItems = sqliteTable(
  "assessment_revision_items",
  {
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    courseId: text("course_id").notNull(),
    concept: text("concept").notNull(),
    label: text("label").notNull(),
    lessonId: text("lesson_id").notNull().default(""),
    sourceAttemptId: text("source_attempt_id").notNull(),
    sourceKind: text("source_kind").notNull(),
    mandatory: text("mandatory"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    readinessPassedAt: text("readiness_passed_at"),
    readinessJson: text("readiness_json").notNull().default("{}"),
  },
  (table) => [
    primaryKey({ columns: [table.learnerId, table.courseId, table.concept] }),
    index("assessment_revision_items_learner_idx").on(table.learnerId, table.courseId, table.readinessPassedAt),
  ],
);

/* ---------------------------------------------------------------------------------
 * Day 1 contracts: signed-in LMS accounts, learner linking and persistent enrolments.
 *
 * An organisation owns cohorts and the grown-ups who work in them. Cohorts hold
 * enrolments, and an enrolment is the durable link between one learner and one
 * cohort: it is removed with the learner and it is the only place a learner is
 * attached to an institution.
 *
 * Two boundaries live in this shape rather than in a route:
 *
 *   1. Organisation data is outside the learner cascade, because an institution
 *      outlives any one learner. Only the enrolment and the academic review carry a
 *      learner identifier, so deleting a learner removes their institutional rows and
 *      nothing about the organisation, its members or its cohorts.
 *   2. An academic review never stores learner code. It stores the scope that was
 *      reviewed, an outcome, and a compact JSON summary of requirement-level evidence,
 *      so a reviewer can decide without a copy of the learner's work.
 * ------------------------------------------------------------------------------- */

export const organisations = sqliteTable(
  "organisations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("school"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [uniqueIndex("organisations_slug_unique").on(table.slug)],
);

/* A signed-in grown-up inside one organisation, identified by the platform identity
 * headers and never by a value the browser chooses. The same person may hold a role
 * in more than one organisation, so the unique pair is the platform identity and the
 * organisation, not the platform identity alone. */
export const organisationMembers = sqliteTable(
  "organisation_members",
  {
    id: text("id").primaryKey(),
    organisationId: text("organisation_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    platformUserId: text("platform_user_id").notNull(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    role: text("role").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (table) => [
    uniqueIndex("organisation_members_identity_unique").on(table.platformUserId, table.organisationId),
    index("organisation_members_org_role_idx").on(table.organisationId, table.role, table.status),
  ],
);

/* A cohort is one teaching group inside one organisation, on one course. The code is
 * unique inside the organisation so a coordinator can name a group the way the school
 * already does. */
export const cohorts = sqliteTable(
  "cohorts",
  {
    id: text("id").primaryKey(),
    organisationId: text("organisation_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    courseId: text("course_id").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("cohorts_organisation_code_unique").on(table.organisationId, table.code),
    index("cohorts_organisation_course_idx").on(table.organisationId, table.courseId, table.status),
  ],
);

/* The persistent enrolment. One row per learner and cohort, kept after a revoke so the
 * history survives and a later re-enrolment updates the same row. It follows the learner
 * and it follows the cohort, so neither a deleted learner nor a closed cohort leaves an
 * orphan behind. */
export const cohortEnrolments = sqliteTable(
  "cohort_enrolments",
  {
    id: text("id").primaryKey(),
    cohortId: text("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    enrolledBy: text("enrolled_by").notNull().default("organisation"),
    enrolledAt: text("enrolled_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (table) => [
    uniqueIndex("cohort_enrolments_pair_unique").on(table.cohortId, table.learnerId),
    index("cohort_enrolments_learner_idx").on(table.learnerId, table.status),
  ],
);

/* The persisted member to cohort assignment. This is the row that decides which cohorts a
 * cohort-scoped grown-up works in. It exists because deriving that scope from "every cohort
 * in the organisation" silently granted a lead, instructor or reviewer access to every
 * cohort in the school, which is the open finding in security PR #3.
 *
 * The assignment is durable and additive: a revoked row is kept so the history of who was
 * assigned, by whom and when survives, and a re-assignment reactivates the same row. It
 * cascades from both the member and the cohort, so neither a removed member nor a closed
 * cohort leaves a scope behind. */
export const memberCohortAssignments = sqliteTable(
  "member_cohort_assignments",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => organisationMembers.id, { onDelete: "cascade" }),
    cohortId: text("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    assignedBy: text("assigned_by").notNull().default("organisation"),
    assignedAt: text("assigned_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (table) => [
    uniqueIndex("member_cohort_assignments_pair_unique").on(table.memberId, table.cohortId),
    index("member_cohort_assignments_member_idx").on(table.memberId, table.status),
    index("member_cohort_assignments_cohort_idx").on(table.cohortId, table.status),
  ],
);

/* The academic review record. It carries requirement-level evidence only: a scope, an
 * outcome and a compact JSON summary. It never holds learner code, and the reviewer
 * reference is nullable so a review outlives the reviewer leaving the organisation. */
export const academicReviews = sqliteTable(
  "academic_reviews",
  {
    id: text("id").primaryKey(),
    cohortId: text("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    learnerId: text("learner_id")
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: "cascade" }),
    reviewerMemberId: text("reviewer_member_id").references(() => organisationMembers.id, { onDelete: "set null" }),
    scope: text("scope").notNull(),
    outcome: text("outcome").notNull().default("pending"),
    evidenceJson: text("evidence_json").notNull().default("{}"),
    notes: text("notes").notNull().default(""),
    createdAt: text("created_at").notNull(),
    decidedAt: text("decided_at"),
  },
  (table) => [
    uniqueIndex("academic_reviews_cohort_learner_scope_unique").on(table.cohortId, table.learnerId, table.scope),
    index("academic_reviews_reviewer_idx").on(table.reviewerMemberId, table.outcome),
  ],
);
