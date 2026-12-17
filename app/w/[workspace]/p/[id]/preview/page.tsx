import { Suspense } from "react";
import { PreviewScreen } from "@/screens/preview";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PreviewScreen />
    </Suspense>
  );
}
