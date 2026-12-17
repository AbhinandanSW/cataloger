import { Suspense } from "react";
import { SalesScreen } from "@/screens/sales";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SalesScreen />
    </Suspense>
  );
}
