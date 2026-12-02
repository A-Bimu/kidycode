import { GUARDIAN_SIGN_IN_PATH } from "./guardian-identity";

const destinations = ["/guardian", "/institution"] as const;
export type AdultDestination = typeof destinations[number];

export function isAdultDestination(path: string | null | undefined): path is AdultDestination {
  return destinations.some(destination => destination === path);
}

export function adultDestination(path: string | null | undefined): AdultDestination {
  return isAdultDestination(path) ? path : "/guardian";
}

export function adultSignInPath(destination: AdultDestination, notice?: "verified" | "reset" | "expired") {
  const search = new URLSearchParams({ next: destination });
  if (notice) search.set("notice", notice);
  return `${GUARDIAN_SIGN_IN_PATH}?${search}`;
}
