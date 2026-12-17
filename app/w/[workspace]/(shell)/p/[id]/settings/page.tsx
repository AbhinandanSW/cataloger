import { Suspense } from "react";
import { PublicationSettingsScreen } from "@/screens/publication_settings";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationSettingsScreen />
    </Suspense>
  );
}
