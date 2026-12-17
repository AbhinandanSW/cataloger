import type { Metadata } from "next";
import { OnboardingScreen } from "@/screens/onboarding";

export const metadata: Metadata = { title: "Create a workspace" };

export default function Page() {
  return <OnboardingScreen />;
}
