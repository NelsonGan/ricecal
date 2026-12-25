import Link from "next/link";

import { SITE_NAME } from "@/lib/site";

/** Where a page sits, matching its `BreadcrumbList`. The last one is itself. */
export function Breadcrumb({
  here,
  via = [],
}: {
  here: string;
  via?: { href: string; label: string }[];
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap gap-x-2 text-[15px] text-soft">
        {[{ href: "/", label: SITE_NAME }, ...via].map((step) => (
          <li key={step.href}>
            <Link className="hover:underline" href={step.href}>
              {step.label}
            </Link>
            <span aria-hidden className="ml-2">
              /
            </span>
          </li>
        ))}
        <li aria-current="page">{here}</li>
      </ol>
    </nav>
  );
}
