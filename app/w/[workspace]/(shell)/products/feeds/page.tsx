import { Suspense } from "react";
import { FeedsScreen } from "@/screens/feeds";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FeedsScreen />
    </Suspense>
  );
}
