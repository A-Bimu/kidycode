import assert from "node:assert/strict";
import {
  adultDestination, adultSignInPath, isAdultDestination, isProtectedAdultDestination,
} from "../../lib/adult-auth-routes.ts";

// Adult sign-in may return to the Adults course, and to nothing else new.
assert.equal(isAdultDestination("/learn/adults"), true);
assert.equal(adultDestination("/learn/adults"), "/learn/adults");
assert.equal(adultSignInPath("/learn/adults"), "/adult-login?next=%2Flearn%2Fadults");
for (const unsafe of ["/learn", "/learn/13-15", "//evil.example", "https://evil.example/learn/adults", "/learn/adults/", null]) {
  assert.equal(adultDestination(unsafe), "/guardian", `${unsafe} must not be a sign-in destination`);
}

// The Google and email flows store the destination without its leading slash, split on ".".
assert.equal(adultDestination(`/${"/learn/adults".slice(1)}`), "/learn/adults");
assert.equal("/learn/adults".includes("."), false);

// Only the guardian and institution pages are proxy protected; the Adults course is not.
assert.equal(isProtectedAdultDestination("/guardian"), true);
assert.equal(isProtectedAdultDestination("/institution"), true);
assert.equal(isProtectedAdultDestination("/learn/adults"), false);

console.log("Adult sign-in destinations: allow list and proxy protection checks passed.");
