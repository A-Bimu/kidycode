import { hashAccessKey, makeAccessKey } from "@/lib/access-keys";
import { courses } from "@/lib/course-catalog";
import { courseRoute } from "@/lib/course-routes";
import { generateConnectCode, groupConnectCode, hashConnectCode } from "@/lib/one-time-codes";

type Enrolment = { admissionSerial: number; linkRef: string };

export function admissionNumber(serial: number): string {
  return `KC-${String(serial).padStart(6, "0")}`;
}

function admissionDetails(row: Enrolment) {
  return { admissionNumber: admissionNumber(row.admissionSerial), linkRef: row.linkRef };
}

export async function enrolChild(db: D1Database, guardianId: string, requestId: string, age: number) {
  const requestKey = `${guardianId}.${requestId}`;
  const existing = () => db.prepare(`
    SELECT e.admission_serial AS admissionSerial, l.link_ref AS linkRef
    FROM learner_enrolments e JOIN guardian_links l ON l.learner_id = e.learner_id
    WHERE e.request_key = ? AND l.guardian_id = ?
  `).bind(requestKey, guardianId).first<Enrolment>();
  const prior = await existing();
  if (prior) return admissionDetails(prior);

  const courseId = age <= 12 ? "ages-10-12" : age <= 15 ? "ages-13-15" : "ages-16-18";
  const theme = courses[courseId].projectChoices[0].id;
  const id = crypto.randomUUID();
  const linkRef = crypto.randomUUID().replaceAll("-", "");
  const code = generateConnectCode();
  const now = new Date().toISOString();
  const [accessHash, digest] = await Promise.all([hashAccessKey(makeAccessKey()), hashConnectCode(code)]);

  try {
    const [, enrolment] = await db.batch<{ admissionSerial: number }>([
      db.prepare(`
        INSERT INTO learner_profiles (id, access_hash, nickname, age, theme, course_id, created_at, last_seen_at)
        VALUES (?, ?, 'Learner', ?, ?, ?, ?, ?)
      `).bind(id, accessHash, age, theme, courseId, now, now),
      db.prepare(`
        INSERT INTO learner_enrolments (learner_id, request_key, sign_in_digest) VALUES (?, ?, ?)
        RETURNING admission_serial AS admissionSerial
      `).bind(id, requestKey, digest),
      db.prepare(`
        INSERT INTO guardian_links (id, link_ref, guardian_id, learner_id, status, initiated_by, connected_at)
        VALUES (?, ?, ?, ?, 'active', 'guardian', ?)
      `).bind(crypto.randomUUID(), linkRef, guardianId, id, now),
    ]);
    return { ...admissionDetails({ admissionSerial: enrolment.results[0].admissionSerial, linkRef }), code: groupConnectCode(code) };
  } catch (error) {
    // A concurrent retry may have completed the same enrolment. The code is shown once.
    const completed = await existing();
    if (completed) return admissionDetails(completed);
    throw error;
  }
}

export async function replaceLearnerSignInCode(db: D1Database, guardianId: string, linkRef: string) {
  const code = generateConnectCode();
  const [digest, accessHash] = await Promise.all([hashConnectCode(code), hashAccessKey(makeAccessKey())]);
  const ownedLearner = `
    SELECT l.learner_id FROM guardian_links l JOIN learner_enrolments e ON e.learner_id = l.learner_id
    WHERE l.guardian_id = ? AND l.link_ref = ? AND l.status = 'active' AND l.initiated_by = 'guardian'
  `;
  const [updated] = await db.batch([
    db.prepare(`UPDATE learner_enrolments SET sign_in_digest = ? WHERE learner_id = (${ownedLearner})`)
      .bind(digest, guardianId, linkRef),
    db.prepare(`UPDATE learner_profiles SET access_hash = ? WHERE id = (${ownedLearner})`)
      .bind(accessHash, guardianId, linkRef),
  ]);
  return updated.meta.changes === 1 ? groupConnectCode(code) : null;
}

export async function signInEnrolledLearner(db: D1Database, code: string) {
  const key = makeAccessKey();
  const [digest, accessHash] = await Promise.all([hashConnectCode(code), hashAccessKey(key)]);
  const learner = await db.prepare(`
    UPDATE learner_profiles SET access_hash = ?, last_seen_at = ?
    WHERE id = (SELECT learner_id FROM learner_enrolments WHERE sign_in_digest = ?)
    RETURNING course_id AS courseId
  `).bind(accessHash, new Date().toISOString(), digest).first<{ courseId: string }>();
  return learner ? { key, coursePath: courseRoute(learner.courseId) } : null;
}
