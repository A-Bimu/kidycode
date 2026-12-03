import { redirect } from "next/navigation";
import { LearnerSignIn } from "@/components/LearnerSignIn";
import { learnerEnrolmentEnabled } from "@/lib/learner-enrolment-mode";

export const dynamic = "force-dynamic";

export const metadata = { title: "Learner sign-in | KidyCode" };

export default function LearnerLoginPage() {
  if (!learnerEnrolmentEnabled()) redirect("/learn");
  return <LearnerSignIn />;
}
