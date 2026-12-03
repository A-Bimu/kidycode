import type { Metadata } from "next";
import { GuardianDashboard } from "@/components/GuardianDashboard";
import { learnerEnrolmentEnabled } from "@/lib/learner-enrolment-mode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Parents and guardians | KidyCode",
  description: "Enrol a child and follow their KidyCode progress.",
};

export default function GuardianPage() {
  return <GuardianDashboard enrolmentEnabled={learnerEnrolmentEnabled()} />;
}
