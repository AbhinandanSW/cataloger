import { Suspense } from "react";
import { FolderScreen } from "@/screens/folder";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FolderScreen />
    </Suspense>
  );
}
