import { Link } from "react-router-dom";
import { useUserRole } from "@/contexts/UserRoleContext";
import { m as motion } from "framer-motion";
import { entrance } from "@/lib/entrance";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Globe,
  Instagram,
  Mail,
  Menu,
  Handshake,
  Shield,
  Users,
} from "lucide-react";
import { faqText, useFaqs } from "@/lib/queries/faqs";
import { useLang } from "@/lib/i18n";
import { PRIMARY_TYPES } from "@/data/vendorTypeLists";
import { SUPPORT_EMAIL, SUPPORT_INSTAGRAM } from "@/lib/supportContact";
import { COMPANY_COPYRIGHT, COMPANY_REGISTRATION_LINE } from "@/lib/company";
import { LEGAL_LINKS } from "@/lib/legalLinks";
import { useOverlayState } from "@/hooks/useBackCloses";
import { useAuth } from "@/contexts/AuthContext";
import { useHomePath } from "@/hooks/useHomePath";
import { useVendorTheme } from "@/hooks/useVendorTheme";
import { useCareersPageOn } from "@/lib/queries/careers";
import { YouTubeFacade } from "@/components/YouTubeFacade";
import sellerVideoPoster from "@/assets/seller-video-poster.webp";
import { FOOTER_SECTIONS } from "@/components/buyer/BuyerFooterLinks";

const fadeIn = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5 } },
};

// What registration actually asks for (submit_vendor_registration(), 2026-11-13). Until 2026-11-14 this
// page's lists, logos, figures and testimonials were invented (ToDo "Remove invented claims", 2026-09-26);
// everything below is something a seller can check in the app.
const documents = [
  "PAN card",
  "A business registration: Udyam, GST or CIN",
  "Aadhaar card, with all but the last four digits masked",
  "Your business details and at least one photo of your premises",
  "Your first product, with a photo and a price",
];

const valueProps = [
  {
    icon: Users,
    title: "Attract new customers",
    desc: "Reach qualified buyers actively looking for verified manufacturers and suppliers.",
  },
  {
    icon: Handshake,
    title: "Buyers pay you directly",
    desc: "You agree the price and terms with each buyer. Plans and ads are optional extras that help more buyers find you.",
  },
  {
    icon: Shield,
    title: "Checked before it goes live",
    // Requirements open to every seller are reviewed; a request sent to one seller isn't (review L-67).
    desc: "Cosora reviews every listing, and every requirement posted to all sellers, before anyone sees it.",
  },
];

const howItWorks = [
  { step: "1", title: "Register", desc: "Add your business details, documents and first product. Cosora reviews your registration before your store goes live." },
  { step: "2", title: "List your products", desc: "Upload products with photos, sizes and prices. Each listing goes live once Cosora has reviewed it." },
  { step: "3", title: "Get requirements and quote", desc: "Buyers post what they need. Matching requirements reach your leads, and you quote and chat directly." },
];

const menuLinks = [
  { label: "Cosora FAQ", href: "/help" },
  { label: "Blogs", href: "/seller/blogs" },
  { label: "About Us", href: "/blogs/about" },
  // The Contact page (Mitra, 2026-11-24): it used to be a mailto link.
  { label: "Contact Us", href: "/contact" },
  // The careers page, shown only while its switch is on (Mitra, 2026-11-20, review L-68; it pointed at a 404).
  { label: "Work with us!", href: "/careers", careers: true },
  { label: "Terms and conditions", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Refund Policy", href: "/refund-policy" },
  { label: "Report Fraud", href: "/report-fraud" },
  { label: "How it works", href: "#how-it-works" },
];

const VendorLanding = () => {
  useVendorTheme();
  // Signed in, the header offers the account's home instead of Login (review L-67).
  const { user } = useAuth();
  const home = useHomePath();
  const careersOn = useCareersPageOn() === true;
  // Back closes the menu (review M-29).
  const [landingMenuOpen, setLandingMenuOpen] = useOverlayState();
  // Seller Registration FAQs are admin-edited in Cosora-Admin (/faqs) and read
  // live, signed out included. They replaced a hardcoded list here (2026-09-23).
  const { data: faqs, isPending: faqsLoading } = useFaqs("seller_registration");
  const lang = useLang();
  // A registered seller reaches this page by going back from Seller Home after registering: the buttons take them home
  // instead of offering to register again (2026-11-14).
  const { vendorRegistered } = useUserRole();
  const startTo = vendorRegistered ? "/seller-home" : "/onboarding";

  return (
    <div className="vendor-shell min-h-screen bg-[#ffffff] text-brand-ink">
      <header className="sticky top-0 z-50 border-b border-brand-border bg-[#ffffff]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="block">
            <img
              src="/cosora-seller-logo.svg"
              alt="Cosora For Sellers"
              className="block h-12 w-auto object-contain sm:h-14"
              draggable={false}
            />
          </Link>
          <div className="flex items-center gap-2">
            {/* One link, not a button inside a link (vendor check 2026-12-23). */}
            <Button asChild
                size="sm" className="h-9 rounded-full bg-brand-vendor px-4 text-sm font-semibold text-[#ffffff] hover:bg-brand-vendor/90">
              <Link to={user ? home : "/login"}>
                {user ? (home === "/seller-home" ? "Go to Seller Home" : "Open Cosora") : "Login"}
              </Link>
            </Button>
            <Sheet open={landingMenuOpen} onOpenChange={setLandingMenuOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-brand-border text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72 border-l border-brand-border bg-[#ffffff] p-4">
                <SheetHeader>
                  <SheetTitle className="text-left text-base font-semibold text-brand-ink">
                    Cosora Menu
                  </SheetTitle>
                </SheetHeader>
                <nav className="mt-4 space-y-2">
                  {menuLinks.filter((item) => !("careers" in item) || careersOn).map((item) => {
                    const isExternal = /^(mailto:|tel:|https?:)/.test(item.href);
                    const isHash = item.href.startsWith("#");
                    // /blogs is the Journal app, reverse-proxied onto this
                    // origin. Same origin, but outside this router, so it needs
                    // a real anchor; a <Link> would match nothing and 404.
                    // Not target="_blank": it is the same site, not a new one.
                    const isProxied = item.href.startsWith("/blogs");
                    if (isExternal || isHash || isProxied) {
                      return (
                        <a
                          key={item.label}
                          href={item.href}
                          target={isExternal ? "_blank" : undefined}
                          rel={isExternal ? "noopener noreferrer" : undefined}
                          className="flex items-center justify-between rounded-xl border border-brand-border px-3 py-2 text-sm font-medium text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                        >
                          {item.label}
                          <ChevronRight className="h-4 w-4 text-brand-ink/60" />
                        </a>
                      );
                    }
                    return (
                      <Link
                        key={item.label}
                        to={item.href}
                        className="flex items-center justify-between rounded-xl border border-brand-border px-3 py-2 text-sm font-medium text-brand-ink transition-colors hover:bg-[#f5f5f5]"
                      >
                        {item.label}
                        <ChevronRight className="h-4 w-4 text-brand-ink/60" />
                      </Link>
                    );
                  })}
                </nav>
                <div className="mt-5 rounded-2xl border border-brand-border bg-[#f5f5f5] p-3 text-xs text-brand-ink/70">
                  For support, write to <span className="font-semibold text-brand-ink" data-no-translate>{SUPPORT_EMAIL}</span>
                </div>
                {/* One link, not a button inside a link (vendor check 2026-12-23). */}
                <Button asChild className="w-full rounded-full bg-brand-vendor text-[#ffffff] hover:bg-brand-vendor/90 mt-4">
                  <Link to={startTo}>
                    {vendorRegistered ? "Go to seller home" : "Get Started"}
                  </Link>
                </Button>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-12 pt-4">
        <div className="flex justify-center">
          <span className="rounded-full border border-brand-border bg-[#f5f5f5] px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-ink">
            Register and sell for free on Cosora, the B2B marketplace for fashion and textiles
          </span>
        </div>

        <motion.section
          variants={fadeIn}
          initial={entrance()}
          animate="visible"
          className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]"
        >
          <div className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 shadow-sm">
            <h1 className="text-2xl font-bold leading-snug sm:text-3xl">
              Sell to fashion and textile buyers,{" "}
              <span className="text-brand-vendor">directly</span>
            </h1>

            <div className="mt-4 overflow-hidden rounded-2xl border border-brand-border bg-[#f5f5f5]">
              <div className="aspect-video w-full">
                {/* YouTube loads on the first tap (speed plan §9.1): the embedded player cost ~2 s of blocking on a phone. */}
                <YouTubeFacade videoId="quogY2hgYFY" title="Cosora Onboarding Video" poster={sellerVideoPoster} />
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
                <Clock className="h-4 w-4 text-brand-vendor" />
                {/* No promised time (review L-67): it depends on the documents to hand. */}
                Get started: have these ready
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {documents.map((doc) => (
                  <div key={doc} className="flex items-start gap-2 text-sm text-brand-ink/70">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-success" />
                    {doc}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {/* One link, not a button inside a link (vendor check 2026-12-23). */}
              <Button asChild className="h-12 w-full rounded-full bg-brand-vendor text-base font-semibold text-[#ffffff] hover:bg-brand-vendor/90">
                <Link to={startTo}>
                  {vendorRegistered ? "Go to seller home" : "Get Started"}
                </Link>
              </Button>
              {/* Was a button with no action (2026-12-12). Seller Home shows where a registration stands, and asks a
                  signed-out visitor to sign in first. Plain words (2026-12-23): it said "View existing applications".
                  A registered seller's main button already goes there. */}
              {!vendorRegistered && (
                <Link
                  to="/seller-home"
                  className="flex min-h-[44px] w-full items-center justify-center text-xs font-medium text-brand-vendor underline"
                >
                  {user ? "Already registered? Open Seller Home" : "Already registered? Sign in"}
                </Link>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-brand-border bg-[#f5f5f5] p-4 shadow-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-brand-ink/60">
                B2B sourcing marketplace
              </span>
              <h2 className="mt-3 text-xl font-bold text-brand-ink">
                Get Seen by Serious Buyers. Get More Orders.
              </h2>
              <p className="mt-2 text-base text-brand-ink/70">
                Cosora is built for manufacturers, wholesalers, and suppliers who want to deal with buyers directly.
              </p>
            </div>

            <div className="overflow-hidden rounded-2xl border border-brand-border shadow-sm">
              {/* No photo: the one here was hotlinked from Unsplash (2026-12-12). */}
              <div className="relative h-48 bg-brand-ink">
                <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center text-[#ffffff]">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffffff]/70">The Cosora marketplace</p>
                  <h3 className="mt-2 text-lg font-bold">Online marketplace for fashion wholesale</h3>
                  <p className="mt-2 text-xs text-[#ffffff]/80">
                    Direct access to top brands and trusted manufacturers.
                  </p>
                  <Link
                    to="/home/new-arrivals"
                    className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#ffffff] px-5 py-2 text-xs font-semibold text-brand-ink hover:bg-[#ffffff]/90"
                  >
                    Explore as Guest
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        <motion.section
          variants={fadeIn}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          className="space-y-4"
        >
          <div className="text-center">
            <h2 className="text-2xl font-bold">Why should you partner with Cosora?</h2>
            <p className="mt-2 text-base text-brand-ink/70">
              Reach the right buyers, stay visible, and grow with trust signals that matter.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {valueProps.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 text-center shadow-sm">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-vendor/10 text-brand-vendor">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-brand-ink">{title}</h3>
                <p className="mt-1 text-sm text-brand-ink/70">{desc}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-center">
            {/* One link, not a button inside a link (vendor check 2026-12-23). */}
            <Button asChild className="rounded-full bg-brand-vendor px-6 py-3 text-sm font-semibold text-[#ffffff] hover:bg-brand-vendor/90">
              <Link to={startTo}>
                {vendorRegistered ? "Go to seller home" : "Get Started"}
              </Link>
            </Button>
          </div>
        </motion.section>

        <motion.section
          variants={fadeIn}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          id="how-it-works"
          className="space-y-4"
        >
          <h2 className="text-center text-2xl font-bold">How it works</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {howItWorks.map((h) => (
              <div key={h.step} className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 shadow-sm">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-vendor/10 text-sm font-bold text-brand-vendor">
                  {h.step}
                </span>
                <p className="mt-3 text-sm font-semibold">{h.title}</p>
                <p className="mt-1 text-sm text-brand-ink/70">{h.desc}</p>
              </div>
            ))}
          </div>
        </motion.section>

        <motion.section
          variants={fadeIn}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          id="faq"
          className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]"
        >
          <div
            data-faq-surface="seller_registration"
            className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 shadow-sm"
          >
            <h3 className="text-lg font-semibold">Frequently asked questions</h3>
            {faqsLoading ? (
              <p className="mt-4 text-sm text-brand-ink/70">Loading questions…</p>
            ) : (
              faqs && faqs.length > 0 && (
                <Accordion type="single" collapsible className="mt-4">
                  {faqs.map((faq) => {
                    // A stored translation (P5) is already in the reader's language.
                    const text = faqText(faq, lang);
                    return (
                      <AccordionItem key={faq.id} value={faq.id} className="border-brand-border" data-no-translate={text.stored || undefined}>
                        <AccordionTrigger className="text-left text-sm font-medium text-brand-ink">
                          {text.question}
                        </AccordionTrigger>
                        {/* whitespace-pre-line: answers can hold line-broken lists. */}
                        <AccordionContent className="whitespace-pre-line text-base text-brand-ink/70">
                          {text.answer}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )
            )}
            <div className="mt-4 rounded-xl border border-brand-border bg-[#f5f5f5] p-3 text-sm text-brand-ink/70">
              Still have questions? Write to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-brand-vendor" data-no-translate>
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>

          {/* No "Limited-Time Offer": nothing about these prices ends (no invented urgency, 2026-12-12). */}
          <div className="rounded-2xl bg-brand-vendor p-4 text-[#ffffff] shadow-sm lg:self-start">
            <h3 className="text-xl font-bold">Pricing</h3>
            <div className="mt-4 grid gap-3">
              <div className="rounded-2xl bg-[#ffffff] p-4 text-brand-ink">
                <p className="text-sm font-semibold">Daily ads start at just</p>
                <p className="mt-1 text-2xl font-bold text-brand-vendor">₹22/day</p>
                <p className="mt-1 text-sm text-brand-ink/70">Start small and scale as you grow.</p>
              </div>
              <div className="rounded-2xl bg-[#ffffff] p-4 text-brand-ink">
                <p className="text-sm font-semibold">Registration Fee</p>
                <p className="mt-1 text-2xl font-bold text-brand-vendor">FREE</p>
                <p className="mt-1 text-sm text-brand-ink/70">Register and list products on the Free plan at no cost.</p>
              </div>
            </div>
            {/* One link, not a button inside a link (vendor check 2026-12-23). */}
            <Button asChild className="h-11 w-full rounded-full bg-[#ffffff] text-sm font-semibold text-brand-vendor hover:bg-[#ffffff]/90 mt-4">
              <Link to={startTo}>
                {vendorRegistered ? "Go to seller home" : "Get Started"}
              </Link>
            </Button>
          </div>
        </motion.section>

        <motion.section
          variants={fadeIn}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 text-center shadow-sm [content-visibility:auto] [contain-intrinsic-size:auto_600px]"
        >
          <h2 className="text-2xl font-bold">Expand your reach</h2>
          <p className="mt-2 text-4xl font-bold text-brand-vendor">150+ countries</p>
          {/* Was an empty grey box with a faint globe, which read as a picture that hadn't loaded (vendor check 2026-12-23). */}
          <Globe className="mx-auto mt-3 h-10 w-10 text-brand-vendor/60" aria-hidden="true" />
          {/* One link, not a button inside a link (vendor check 2026-12-23). */}
          <Button asChild className="rounded-full bg-brand-vendor px-6 py-3 text-sm font-semibold text-[#ffffff] hover:bg-brand-vendor/90 mt-4">
            <Link to={startTo}>
              {vendorRegistered ? "Go to seller home" : "Get Started"}
            </Link>
          </Button>
        </motion.section>

        <motion.section
          variants={fadeIn}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] [content-visibility:auto] [contain-intrinsic-size:auto_600px]"
        >
          <div className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 shadow-sm">
            <h3 className="text-base font-semibold">Who sells on Cosora</h3>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PRIMARY_TYPES.map((t) => (
                <div
                  key={t.value}
                  className="flex h-16 items-center justify-center rounded-xl border border-brand-border bg-[#f5f5f5] px-2 text-center text-sm font-medium text-brand-ink"
                >
                  {t.label}
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-brand-border bg-[#f5f5f5] p-3 text-sm text-brand-ink/70">
              Explore as Guest takes you to the buyer view at cosora.in.
            </div>
          </div>

          <div className="space-y-3">
            {[
              {
                title: "Built for fashion and textile sourcing",
                desc: "Apparel, fabrics, trims, labels, packaging and the services around them, in one marketplace.",
              },
              {
                title: "Requirements come to you",
                desc: "Buyers post what they need, and the requirements that fit your products reach your leads first.",
              },
              {
                title: "In your language",
                desc: "Use Cosora in English, Hindi or Gujarati.",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-brand-border bg-[#ffffff] p-4 shadow-sm">
                <p className="text-sm font-semibold text-brand-ink">{item.title}</p>
                <p className="mt-1 text-sm text-brand-ink/70">{item.desc}</p>
              </div>
            ))}
          </div>
        </motion.section>
      </main>

      <footer className="border-t border-brand-border bg-[#f5f5f5] px-4 py-6 [content-visibility:auto] [contain-intrinsic-size:auto_600px]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-sm text-brand-ink/70 sm:flex-row">
          <div className="flex items-center gap-4">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="flex items-center gap-1.5 font-medium text-brand-ink"
            >
              <Mail className="h-4 w-4 text-brand-vendor" /> <span data-no-translate>{SUPPORT_EMAIL}</span>
            </a>
            <a
              href={SUPPORT_INSTAGRAM}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 font-medium text-brand-ink"
            >
              <Instagram className="h-4 w-4 text-brand-vendor" /> Instagram
            </a>
          </div>
        </div>
        {/* The marketplace's main sections, as on every buyer page: /seller led nowhere but the legal pages (vendor check
            2026-12-23), so a buyer or a search engine that landed here had no way into the marketplace. */}
        <nav aria-label="Site" className="mx-auto mt-5 grid max-w-6xl grid-cols-2 gap-x-6 gap-y-4 border-t border-brand-border pt-4 sm:grid-cols-3">
          {FOOTER_SECTIONS.map((sec) => (
            <div key={sec.title}>
              <h2 className="mb-1 text-sm font-bold text-brand-ink">{sec.title}</h2>
              <ul>
                {sec.links.filter((l) => l.href !== "/seller").map((l) => (
                  <li key={l.href}>
                    {l.external
                      ? <a href={l.href} className="inline-flex min-h-10 items-center text-sm text-brand-ink/70 hover:text-brand-ink hover:underline">{l.label}</a>
                      : <Link to={l.href} className="inline-flex min-h-10 items-center text-sm text-brand-ink/70 hover:text-brand-ink hover:underline">{l.label}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        {/* Who runs Cosora (Mitra, 2026-11-24): the same line, links, address and CIN as every public page. */}
        <div className="mx-auto mt-5 max-w-6xl border-t border-brand-border pt-4 text-xs text-brand-ink/60">
          <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-2">
            {LEGAL_LINKS.map((l) =>
              "external" in l ? (
                <a key={l.href} href={l.href} className="font-medium text-brand-ink/80 hover:text-brand-ink">{l.label}</a>
              ) : (
                <Link key={l.href} to={l.href} className="font-medium text-brand-ink/80 hover:text-brand-ink">{l.label}</Link>
              ),
            )}
          </nav>
          <p className="mt-3" data-no-translate>{COMPANY_COPYRIGHT}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-brand-ink/50" data-no-translate>
            {COMPANY_REGISTRATION_LINE}
          </p>
        </div>
      </footer>
    </div>
  );
};

export default VendorLanding;
