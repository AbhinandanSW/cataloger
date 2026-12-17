import type { Metadata } from "next";
import { ApiDocsScreen } from "@/screens/api_docs";

export const metadata: Metadata = {
  title: "API reference",
  description: "Read and manage publications, products, analytics and orders from your own platform.",
};

export default function Page() {
  return <ApiDocsScreen />;
}
