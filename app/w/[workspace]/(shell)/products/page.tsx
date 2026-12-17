import { Suspense } from "react";
import { ProductsScreen } from "@/screens/products";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ProductsScreen />
    </Suspense>
  );
}
