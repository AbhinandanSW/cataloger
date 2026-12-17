import { Suspense } from "react";
import { NewCatalogScreen } from "@/screens/new_catalog";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <NewCatalogScreen />
    </Suspense>
  );
}
