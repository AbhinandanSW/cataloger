import type { Metadata } from "next";
import { LoginScreen } from "@/screens/auth/login";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return <LoginScreen />;
}
