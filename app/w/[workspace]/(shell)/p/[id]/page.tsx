import { Suspense } from "react";
import { PublicationOverviewScreen } from "@/screens/publication_overview";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationOverviewScreen />
    </Suspense>
  );
}
