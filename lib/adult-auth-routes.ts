import { GUARDIAN_SIGN_IN_PATH } from "./guardian-identity";

/* Pages the proxy keeps behind a verified adult session. */
const protectedDestinations = ["/guardian", "/institution"] as const;
/* Every page adult sign-in may return to. The Adults course is not proxy protected:
 * it renders for anyone, but only a verified adult can create an Adults profile while
 * learner enrolment is on (app/api/learners/route.ts). */
const destinations = [...protectedDestinations, "/learn/adults"] as const;
export type AdultDestination = typeof destinations[number];
export const adultGoogleAuthPath = "/api/adult-auth/google";

export function isAdultDestination(path: string | null | undefined): path is AdultDestination {
  return destinations.some(destination => destination === path);
}

export function isProtectedAdultDestination(path: string | null | undefined): path is typeof protectedDestinations[number] {
  return protectedDestinations.some(destination => destination === path);
}

export function adultDestination(path: string | null | undefined): AdultDestination {
  return isAdultDestination(path) ? path : "/guardian";
}

export function adultSignInPath(destination: AdultDestination, notice?: "verified" | "reset" | "expired" | "google-error") {
  const search = new URLSearchParams({ next: destination });
  if (notice) search.set("notice", notice);
  return `${GUARDIAN_SIGN_IN_PATH}?${search}`;
}
