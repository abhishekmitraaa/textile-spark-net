import { Link } from "react-router-dom";
import { LegalFooter } from "@/components/LegalFooter";

type FooterLink = { label: string; href: string; external?: boolean };

export const FOOTER_SECTIONS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Shop",
    links: [
      { label: "New Arrivals", href: "/home/new-arrivals" },
      { label: "Categories", href: "/categories" },
      { label: "Trends", href: "/home/trends" },
      { label: "Sale", href: "/home/sale" },
      { label: "Video Close-Ups", href: "/video-closeups" },
      { label: "Browse Products", href: "/search/results" },
    ],
  },
  {
    title: "Services",
    links: [
      { label: "Post Requirement", href: "/requirement/post-requirement" },
      { label: "Service Vendors", href: "/services" },
      { label: "Freelancers", href: "/freelancers" },
      { label: "Cosora Studio", href: "/cosora-studio" },
    ],
  },
  {
    title: "Cosora",
    links: [
      { label: "Cosora Home", href: "/" },
      { label: "Sell on Cosora", href: "/seller" },
      // The Journal is served by another app at this address (vercel.json), so it is a plain link.
      { label: "Blogs", href: "/blogs", external: true },
      { label: "Help & Support", href: "/help" },
      { label: "Report Fraud", href: "/report-fraud" },
      { label: "Grievance Officer", href: "/grievance" },
    ],
  },
];

const LINK = "inline-flex min-h-11 items-center text-sm text-gray-600 transition-colors hover:text-gray-900 hover:underline lg:min-h-8";

/** What <BuyerFooter> draws. Its own file: nothing on a page's first screen needs it. */
export default function BuyerFooterLinks() {
  return (
    <div
      data-buyer-footer
      className="border-t border-gray-200 bg-gray-50 pb-[calc(var(--bottom-nav-h,0px)+var(--pinned-bar-h,0px)+1rem)] [content-visibility:auto] [contain-intrinsic-size:auto_640px] lg:[contain-intrinsic-size:auto_360px]"
    >
      <div className="mx-auto max-w-6xl px-4 pt-6 lg:px-6 lg:pt-10">
        <nav aria-label="Site" className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
          {FOOTER_SECTIONS.map((s) => (
            <div key={s.title}>
              <h2 className="mb-1 text-sm font-bold text-gray-900">{s.title}</h2>
              <ul>
                {s.links.map((l) => (
                  <li key={l.href}>
                    {l.external
                      ? <a href={l.href} className={LINK}>{l.label}</a>
                      : <Link to={l.href} className={LINK}>{l.label}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <LegalFooter className="mt-6" />
      </div>
    </div>
  );
}
