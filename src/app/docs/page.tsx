import type { Metadata } from "next";
import { PageJsonLd } from "@/components/json-ld";
import { docBySlug } from "@/content/docs";
import { DocPage } from "./doc-page";

const doc = docBySlug("")!;
export const metadata: Metadata = { title: { absolute: "Heardex docs: getting started" }, description: doc.description, alternates: { canonical: "/docs" } };

export default function DocsHome() {
  return (
    <>
      <PageJsonLd kind="doc" path="/docs" name="Heardex docs: getting started" description={doc.description} crumbs={[{ name: "Docs", path: "/docs" }]} />
      <DocPage doc={doc} />
    </>
  );
}
