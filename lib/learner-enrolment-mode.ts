import { env } from "cloudflare:workers";

export function learnerEnrolmentEnabled(): boolean {
  return env.KIDYCODE_LEARNER_ENROLMENT === "1";
}
