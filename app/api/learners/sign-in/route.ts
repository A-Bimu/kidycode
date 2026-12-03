import { z } from "zod";
import { enrolledSessionCookie } from "@/lib/access-keys";
import { clearSessionCookie, isSameOriginMutation } from "@/lib/kidycode-adult-session";
import { learnerEnrolmentEnabled } from "@/lib/learner-enrolment-mode";
import { signInEnrolledLearner } from "@/lib/learner-enrolments";
import { normaliseConnectCode } from "@/lib/one-time-codes";
import { databaseError, getDatabase } from "@/lib/server-database";

const input = z.object({ code: z.string().min(1).max(32) }).strict();

export async function POST(request: Request) {
  if (!learnerEnrolmentEnabled()) return Response.json({ error: "Learner sign-in is unavailable." }, { status: 404 });
  if (!isSameOriginMutation(request)) return Response.json({ error: "Request origin rejected." }, { status: 403 });
  const headers = { "cache-control": "no-store" };
  const parsed = input.safeParse(await request.json().catch(() => null));
  const code = parsed.success && normaliseConnectCode(parsed.data.code);
  if (!code) return Response.json({ error: "Enter the sign-in code your grown-up gave you." }, { status: 400, headers });
  try {
    const result = await signInEnrolledLearner(getDatabase(), code);
    if (!result) return Response.json({ error: "That sign-in code did not work. Check it with your grown-up." }, { status: 401, headers });
    const response = Response.json({ coursePath: result.coursePath }, { headers });
    response.headers.append("set-cookie", enrolledSessionCookie(result.key));
    response.headers.append("set-cookie", clearSessionCookie(request));
    return response;
  } catch (error) {
    return databaseError(error);
  }
}
