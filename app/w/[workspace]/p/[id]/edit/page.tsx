import { Suspense } from "react";
import { EditorScreen } from "@/screens/editor";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <EditorScreen />
    </Suspense>
  );
}
