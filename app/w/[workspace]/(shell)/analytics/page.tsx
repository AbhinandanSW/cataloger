import { Suspense } from "react";
import { AnalyticsScreen } from "@/screens/analytics";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <AnalyticsScreen />
    </Suspense>
  );
}
