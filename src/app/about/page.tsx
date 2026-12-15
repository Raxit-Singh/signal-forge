import type { Metadata } from "next";
import Link from "next/link";
import { PageJsonLd } from "@/components/json-ld";
import { PageHero } from "@/components/marketing/page-hero";
import { LEGAL } from "@/lib/legal";
import { signedOutStart } from "@/lib/early-access";

const TITLE = "About Heardex";
const DESCRIPTION = "Why Heardex exists, how it works and who runs it: social listening for product teams, built in Vadodara, India.";

export const metadata: Metadata = { title: "About", description: DESCRIPTION, alternates: { canonical: "/about" } };

export default function AboutPage() {
  const { product, operator, country, address, email, replyDays } = LEGAL;
  const start = signedOutStart();
  return (
    <article className="hx-frame mx-auto max-w-[1560px] pb-[clamp(96px,14vh,160px)]">
      <PageJsonLd kind="page" path="/about" name={TITLE} description={DESCRIPTION} crumbs={[{ name: "About", path: "/about" }]} />
      <div className="mx-auto max-w-[760px]">
        <PageHero sky="threads" size="lg" className="!pb-[clamp(72px,10vh,120px)]" eyebrow="About"
          title="Your users are already telling you what's wrong."
          lede={`${product} finds what people say about your product in public, and turns it into a ranked list of issues.`} />
        <div className="hx-prose hx-rise relative z-10">
          <h2>Why it exists</h2>
          <p>
            Most people who hit a bug or miss a feature never open a support ticket. They post about it: a Reddit thread, a
            Hacker News comment, a GitHub issue, an app store review. That feedback is honest and specific, but it is spread
            across dozens of places, and nobody on the team has time to read all of them every day.
          </p>
          <p>{product} reads them for you, so the team can spend its time fixing the right things.</p>

          <h2>How it works</h2>
          <ul>
            <li>You add a keyword for your product, and for competitors you want to watch.</li>
            <li>{product} searches public posts across the sources on your plan and checks that each one is really about your product.</li>
            <li>Each mention is sorted into bug reports, feature requests, complaints and testimonials.</li>
            <li>Posts about the same problem are grouped into one issue, ranked by how many people raised it and whether it is growing.</li>
            <li>You can read it in the app, or ask Claude, ChatGPT or Cursor about it through the <Link href="/docs/mcp">MCP connector</Link>.</li>
          </ul>

          <h2>What we stand by</h2>
          <ul>
            <li><strong>Public posts only.</strong> {product} reads what anyone can already see.</li>
            <li><strong>Facts before guesses.</strong> Ranking starts from what can be counted. AI judgements such as severity are shown separately.</li>
            <li><strong>No surprise bills.</strong> When a month&apos;s mentions run out, new ones wait; there are no overage charges and plans never upgrade on their own.</li>
            <li><strong>No tracking.</strong> The site uses only the cookies needed to sign in and remember settings, and counts visits as anonymous daily totals. See the <Link href="/legal/cookies">cookie policy</Link>.</li>
            <li><strong>Leave any time.</strong> Billing is monthly or yearly, and you can cancel any time. See the <Link href="/legal/refunds">refund policy</Link>.</li>
          </ul>

          <h2>Who runs it</h2>
          <p>
            {product} is built and run by {operator} in {country}. Questions, bug reports and feature requests
            go to the person who builds it.
          </p>
          {address && <address className="not-italic">{address}</address>}

          <h2>Get in touch</h2>
          <p>
            Email <a href={`mailto:${email}`}>{email}</a>. We reply within {replyDays} business days. More on the{" "}
            <Link href="/legal/contact">contact page</Link>.
          </p>
        </div>
        <div className="mt-14 flex flex-wrap gap-2">
          <Link href={start.href} className="hx-nav is-primary">{start.label}</Link>
          <Link href="/docs" className="hx-nav">Read the docs</Link>
        </div>
      </div>
    </article>
  );
}
