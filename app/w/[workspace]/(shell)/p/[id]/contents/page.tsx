import { Suspense } from "react";
import { PublicationContentsScreen } from "@/screens/publication_contents";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationContentsScreen />
    </Suspense>
  );
}
