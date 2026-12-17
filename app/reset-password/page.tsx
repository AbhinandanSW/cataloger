import type { Metadata } from "next";
import { ResetPasswordScreen } from "@/screens/auth/reset_password";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return <ResetPasswordScreen />;
}
