import { Suspense } from "react";
import { ArchiveScreen } from "@/screens/archive";

/** /v/<workspace>: every live publication of a workspace. */
export default function Page() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#f6f6f6]" />}>
      <ArchiveScreen />
    </Suspense>
  );
}
