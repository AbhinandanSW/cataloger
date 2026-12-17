import { Suspense } from "react";
import { FeedScreen } from "@/screens/feed";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FeedScreen />
    </Suspense>
  );
}
