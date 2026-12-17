import { Suspense } from "react";
import { PublicationAnalyticsScreen } from "@/screens/publication_analytics";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationAnalyticsScreen />
    </Suspense>
  );
}
