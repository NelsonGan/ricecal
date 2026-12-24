import Link from "next/link";

import { Footer, Header } from "@/components/site-chrome";
import { CONTACT_EMAIL, LEGAL_LAST_UPDATED } from "@/lib/site";

export type LegalBlock =
  | { kind: "p"; text: string }
  | { href: string; kind: "link"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "h3"; text: string }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "note"; text: string };

export type LegalSection = {
  blocks: LegalBlock[];
  id: string;
  title: string;
};

function Blocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "p":
            return <p key={index}>{block.text}</p>;
          case "link":
            return (
              <p key={index}>
                <a
                  href={block.href}
                  target="_blank"
                  rel="noreferrer"
                  className="link"
                >
                  {block.text}
                </a>
              </p>
            );
          case "h3":
            return (
              <h3 key={index} className="pt-2">
                {block.text}
              </h3>
            );
          case "ul":
            return (
              <ul key={index}>
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            );
          case "note":
            return (
              <p className="reading-note" key={index}>
                {block.text}
              </p>
            );
          case "table":
            return (
              <div key={index} className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      {block.headers.map((header) => (
                        <th key={header}>{header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row) => (
                      <tr key={row.join("|")}>
                        {row.map((cell) => (
                          <td key={cell}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}

/** The long pages: a title, a list of what is in it, and the text. */
export function LegalPage({
  action,
  intro,
  sections,
  title,
}: {
  /** Optional call to action, shown between the intro and the contents. */
  action?: React.ReactNode;
  intro: string;
  sections: LegalSection[];
  title: string;
}) {
  return (
    <>
      <Header />

      <main className="flex-1">
        <div className="wrap pt-6 pb-20 md:pt-10 md:pb-32">
          <h1>{title}</h1>
          <p className="mt-4 text-soft">Last updated {LEGAL_LAST_UPDATED}</p>
          <p className="lede !text-fore">{intro}</p>

          <div className="mt-12 grid gap-x-20 gap-y-12 md:mt-16 lg:grid-cols-[280px_minmax(0,1fr)]">
            <nav
              aria-labelledby="on-this-page"
              className="lg:sticky lg:top-24 lg:max-h-[calc(100svh-7rem)] lg:self-start lg:overflow-y-auto"
            >
              <h2 className="text-[17px] font-[600] tracking-normal" id="on-this-page">
                On this page
              </h2>
              <ol className="mt-3 grid gap-2 text-[16px] leading-snug text-soft">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a className="hover:underline" href={`#${section.id}`}>
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="max-w-[44em] min-w-0">
              {action ? <div className="legal-action mb-14">{action}</div> : null}

              <div className="reading grid gap-14">
                {sections.map((section) => (
                  <section
                    className="grid scroll-mt-24 gap-4"
                    id={section.id}
                    key={section.id}
                  >
                    <h2>{section.title}</h2>
                    <Blocks blocks={section.blocks} />
                  </section>
                ))}

                <section className="grid gap-4">
                  <h2>Talk to a person</h2>
                  <p>
                    Anything on this page, and anything not on it, goes to{" "}
                    <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
                      {CONTACT_EMAIL}
                    </a>
                    . There is also a{" "}
                    <Link className="link" href="/contact">
                      contact page
                    </Link>{" "}
                    if you would rather fill something in.
                  </p>
                </section>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
