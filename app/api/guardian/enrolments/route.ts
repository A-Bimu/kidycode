import { z } from "zod";
import { establishGuardian, guardianUnauthorized } from "@/lib/guardian-auth";
import { isSameOriginMutation } from "@/lib/kidycode-adult-session";
import { learnerEnrolmentEnabled } from "@/lib/learner-enrolment-mode";
import { enrolChild, replaceLearnerSignInCode } from "@/lib/learner-enrolments";
import { databaseError, getDatabase } from "@/lib/server-database";

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("enrol"),
    age: z.number().int().min(10).max(18),
    adultGuardianConfirmation: z.literal(true),
    requestId: z.string().uuid(),
  }).strict(),
  z.object({ action: z.literal("replace-code"), linkRef: z.string().min(1).max(64) }).strict(),
]);

export async function POST(request: Request) {
  if (!learnerEnrolmentEnabled()) return Response.json({ error: "Enrolling is unavailable." }, { status: 404 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Request origin rejected." }, { status: 403 });
  const headers = { "cache-control": "no-store" };
  try {
    const guardian = await establishGuardian(request);
    if (!guardian) return guardianUnauthorized();
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Check the learner’s age and confirm you are their parent or guardian and are 18 or older." }, { status: 400 });

    const db = getDatabase();
    const account = guardian.account.id;
    if (parsed.data.action === "replace-code") {
      const code = await replaceLearnerSignInCode(db, account, parsed.data.linkRef);
      if (!code) return Response.json({ error: "This learner could not be found." }, { status: 404 });
      return Response.json({ code }, { headers });
    }

    const details = await enrolChild(db, account, parsed.data.requestId, parsed.data.age);
    return Response.json(details, { status: "code" in details ? 201 : 200, headers });
  } catch (error) {
    return databaseError(error);
  }
}
