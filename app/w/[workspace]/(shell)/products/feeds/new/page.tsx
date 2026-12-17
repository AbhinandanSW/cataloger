import { Suspense } from "react";
import { NewFeedScreen } from "@/screens/new_feed";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <NewFeedScreen />
    </Suspense>
  );
}
