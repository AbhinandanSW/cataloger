import { Suspense } from "react";
import { PublicationsScreen } from "@/screens/publications";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationsScreen />
    </Suspense>
  );
}
