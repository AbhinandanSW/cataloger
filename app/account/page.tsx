import type { Metadata } from "next";
import { AccountScreen } from "@/screens/account";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return <AccountScreen />;
}
