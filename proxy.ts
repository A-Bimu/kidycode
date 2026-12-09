import { NextResponse } from "next/server";
import { adultSignInPath, isProtectedAdultDestination } from "@/lib/adult-auth-routes";
import { readInstitutionIdentity } from "@/lib/institution-identity";

export async function proxy(request: Request) {
  const { pathname } = new URL(request.url);
  const destination = pathname.replace(/\.rsc$/, "").replace(/\/$/, "");
  if (!isProtectedAdultDestination(destination)) return NextResponse.next();

  const headers = { "cache-control": "private, no-store" };
  if (await readInstitutionIdentity(request)) return NextResponse.next({ headers });
  return new Response(null, {
    status: 307,
    headers: { ...headers, location: adultSignInPath(destination) },
  });
}

export const config = {
  matcher: ["/guardian/:path*", "/institution/:path*", "/guardian.rsc", "/institution.rsc"],
};
