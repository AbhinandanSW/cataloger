import type { Metadata } from "next";
import { ForgotPasswordScreen } from "@/screens/auth/forgot_password";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return <ForgotPasswordScreen />;
}
