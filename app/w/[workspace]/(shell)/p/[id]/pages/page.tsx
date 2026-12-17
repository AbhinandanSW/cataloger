import { Suspense } from "react";
import { PublicationPagesScreen } from "@/screens/publication_pages";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicationPagesScreen />
    </Suspense>
  );
}
