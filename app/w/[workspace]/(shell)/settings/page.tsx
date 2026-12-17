import { Suspense } from "react";
import { SettingsScreen } from "@/screens/settings";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsScreen />
    </Suspense>
  );
}
