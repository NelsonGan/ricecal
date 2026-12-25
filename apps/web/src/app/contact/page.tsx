import type { Metadata } from "next";
import Link from "next/link";

import { Footer, Header } from "@/components/site-chrome";
import { pageMetadata } from "@/lib/seo";
import { CONTACT_EMAIL, DISCORD_URL } from "@/lib/site";

import { ContactForm } from "./contact-form";

export const metadata: Metadata = pageMetadata({
  description:
    "Get in touch with RiceCal. Email support@ricecal.app or join the Discord. A person reads every message.",
  path: "/contact",
  title: "Contact",
});

const CHANNELS = [
  {
    body: "Support, bugs, billing, deletion requests. We answer within two working days.",
    cta: CONTACT_EMAIL,
    href: `mailto:${CONTACT_EMAIL}`,
    title: "Email us",
  },
  {
    body: "Portion arguments, feature requests, and the people building it.",
    cta: "Join the server",
    href: DISCORD_URL,
    title: "Discord",
  },
];

export default function Contact() {
  return (
    <>
      <Header />

      <main className="flex-1">
        <div className="wrap pt-6 pb-20 md:pt-10 md:pb-32">
          <h1>Contact</h1>
          <p className="lede">
            A person reads every message. Tell us what broke, what is missing, or
            what would make the app better.
          </p>

          <div className="mt-10 grid gap-x-20 gap-y-14 md:mt-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <ContactForm />

            <div className="grid content-start gap-9">
              {CHANNELS.map((channel) => (
                <div key={channel.title}>
                  <h2 className="text-[19px] font-[600] tracking-normal">{channel.title}</h2>
                  <p className="mt-1 text-soft">{channel.body}</p>
                  <a
                    className="link mt-1 inline-block"
                    href={channel.href}
                    rel="noopener noreferrer"
                    target={channel.href.startsWith("http") ? "_blank" : undefined}
                  >
                    {channel.cta}
                  </a>
                </div>
              ))}

              <div>
                <h2 className="text-[19px] font-[600] tracking-normal">Before you write</h2>
                <ul className="mt-1 grid gap-3 text-soft">
                  <li>
                    Deleting your account takes two taps{" "}
                    <Link className="link" href="/data-deletion">
                      inside the app
                    </Link>
                    ; the page says what to cancel first.
                  </li>
                  <li>
                    Refunds go through Apple and Google, not us. The{" "}
                    <Link className="link" href="/terms">
                      Terms of Use
                    </Link>{" "}
                    explain why, and we will still help you make the case.
                  </li>
                  <li>
                    Something wrong with a meal? The dish name and roughly when
                    you logged it is enough for us to find it.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
