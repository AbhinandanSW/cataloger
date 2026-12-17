import type { Metadata } from "next";
import { SignupScreen } from "@/screens/auth/signup";

export const metadata: Metadata = { title: "Create account" };

export default function Page() {
  return <SignupScreen />;
}
