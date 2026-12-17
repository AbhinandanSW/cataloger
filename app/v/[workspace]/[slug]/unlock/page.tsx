import { Suspense } from "react";
import { UnlockScreen } from "@/screens/viewer/unlock";

/** /v/<workspace>/<slug>/unlock: the password prompt at its own address. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <UnlockScreen />
    </Suspense>
  );
}
