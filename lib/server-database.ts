import { env } from "cloudflare:workers";
import { hashAccessKey } from "@/lib/access-keys";

export function getDatabase(): D1Database {
  if (!env.DB) {
    throw new Error("KidyCode progress storage is temporarily unavailable.");
  }

  return env.DB;
}

export function databaseError(error: unknown): Response {
  const detail = error instanceof Error ? error.message : "Unexpected database error";
  console.error("KidyCode database request failed", detail);
  return Response.json(
    { error: "Progress could not be saved right now. Your work is still on screen, so please try again." },
    { status: 503 },
  );
}

export async function authenticateLearner(request: Request): Promise<{
  id: string;
  nickname: string;
  age: number;
  theme: string;
  courseId: "ages-10-12" | "ages-13-15" | "ages-16-18" | "adults";
} | null> {
  const cookieValue = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("kidycode_session="))
    ?.slice("kidycode_session=".length);
  let cookieParts: string[] = [];
  try {
    cookieParts = cookieValue ? decodeURIComponent(cookieValue).split(".") : [];
  } catch {
    cookieParts = [];
  }
  const headerId = request.headers.get("x-kidycode-learner")?.trim();
  const headerKey = request.headers.get("x-kidycode-key")?.trim();
  const legacyCookie = cookieParts.length === 2;
  const learnerId = headerId || (legacyCookie ? cookieParts[0] : undefined);
  const accessKey = headerKey || (legacyCookie ? cookieParts[1] : cookieParts[0]);
  if (!accessKey || accessKey.length > 128 || (headerKey && !headerId)) return null;

  const accessHash = await hashAccessKey(accessKey);
  const database = getDatabase();
  const query = "SELECT id, nickname, age, theme, course_id AS courseId FROM learner_profiles";
  const learner = await (learnerId
    ? database.prepare(`${query} WHERE id = ? AND access_hash = ?`).bind(learnerId, accessHash)
    : database.prepare(`${query} WHERE access_hash = ?`).bind(accessHash))
    .first<{
      id: string;
      nickname: string;
      age: number;
      theme: string;
      courseId: "ages-10-12" | "ages-13-15" | "ages-16-18" | "adults";
    }>();

  if (!learner) return null;
  return learner;
}

export function unauthorized(): Response {
  return Response.json({ error: "This learner profile could not be verified." }, { status: 401 });
}
