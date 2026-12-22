import { ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import CosoraLogo from "@/components/CosoraLogo";
import { usePageMeta } from "@/lib/pageMeta";
import { NOT_FOUND } from "@/lib/seo";

/**
 * Unknown URLs are served dist/404.html at a real 404 status (see vercel.json and scripts/spa-routes.mjs), and that
 * file boots the app into this page. Its own title and "noindex" are a backstop for the cases the status cannot cover:
 * a route in the allowlist that renders this page anyway, and any place that serves index.html for every path (vite
 * dev, previews).
 *
 * It was a grey "404" with one link (buyer check, 2026-12-22): someone who followed an old link now gets plain words
 * and the places they were most likely after.
 */
const PLACES = [
  { label: "New Arrivals", to: "/home/new-arrivals" },
  { label: "Categories", to: "/categories" },
  { label: "Search products", to: "/search" },
  { label: "Help & Support", to: "/help" },
];

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  usePageMeta(NOT_FOUND);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-gray-100 px-4 py-4">
        <Link to="/" className="inline-block"><CosoraLogo height={26} /></Link>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 py-14 text-center sm:py-20">
        <h1 className="text-2xl font-bold text-gray-900">Page not found</h1>
        <p className="mt-3 text-base text-gray-600">
          This page has moved or never existed. Check the address, or carry on from here:
        </p>
        <nav aria-label="Where to go next" className="mt-8 divide-y divide-gray-100 rounded-2xl border border-gray-200 text-left">
          {PLACES.map((p) => (
            <Link key={p.to} to={p.to} className="flex min-h-14 items-center justify-between px-5 text-base font-semibold text-gray-900 hover:text-brand-buyer">
              {p.label} <ChevronRight className="h-5 w-5 text-gray-400" aria-hidden />
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
};

export default NotFound;
