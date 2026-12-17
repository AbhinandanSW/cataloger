import { Suspense } from "react";
import { IntegrationsScreen } from "@/screens/integrations";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <IntegrationsScreen />
    </Suspense>
  );
}
