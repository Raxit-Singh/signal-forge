import { jsonLdScript, pageStructuredData } from "@/lib/structured-data";
import { publicEnv } from "@/lib/env";

/** Structured data for an inner marketing page. A data block, so the CSP doesn't apply. */
export function PageJsonLd(props: Parameters<typeof pageStructuredData>[1]) {
  const base = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(pageStructuredData(base, props)) }} />;
}
