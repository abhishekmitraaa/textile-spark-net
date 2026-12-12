import { Link } from "react-router-dom";
import { useStepBack } from "@/hooks/useStepBack";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Mail, Star, Globe, Share2, Package, Tag, Image, FileText, Building2, Users, Send, Calendar, ClipboardList, Check, IndianRupee, Factory } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useProfileScoreState, PROFILE_SCORE_WEIGHTS } from "@/lib/queries/vendorDashboard";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};
const listContainer = {
  show: { transition: { staggerChildren: 0.055 } },
};
const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};

// Each tile deep-links to the exact control that fills it in. `?focus=` is read
// by BusinessProfile, which either scrolls to the section or opens the relevant
// modal; landing on /my-store (as these all used to) left the vendor to hunt for
// the field themselves.
//
// `key` ties each tile to one of the thirteen scoring signals in
// vendorDashboard.ts, so its badge is the real state of that signal for this
// vendor. The badges used to be LITERALS — "Missing", "Trending", "Pending",
// null — identical for every vendor, so someone who had written their About Us,
// picked their categories and listed twenty products still saw a red "Missing"
// on all three, and "12 essential details are still missing" underneath.
// The tiles use the same words as the score's suggestions on Analytics and Seller Home (profileScoreSignals, 2026-12-12):
// they read "Business Picture add 5 hd Photos", "Add Upto 10 Products with Price & Image", "Send upto 2 quotations".
const scoreItems = [
  { key: "contactDetails",  label: "Check your contact details", href: "/business-profile?focus=contact-details", Icon: ClipboardList },
  { key: "aboutUs",         label: "Write an About Us section", href: "/business-profile?focus=about-us", Icon: Building2 },
  // Met by a listing Cosora approved and buyers can see (SH-046: it said "Complete product details").
  { key: "liveProduct",     label: "Get a listing approved", href: "/products", Icon: Package },
  { key: "category",        label: "Pick the categories you sell in", href: "/business-profile?focus=business-category", Icon: Tag },
  { key: "officePhotos",    label: "Upload 5 photos of your premises", href: "/business-profile?focus=office-pictures", Icon: Image },
  { key: "tenProducts",     label: "List 10 products", href: "/upload", Icon: FileText },
  { key: "email",           label: "Add a business email", href: "/business-profile?focus=contact-details", Icon: Mail },
  { key: "reviews",         label: "Collect 20 buyer reviews", href: "/reviews", Icon: Star },
  { key: "social",          label: "Link a social profile", href: "/add-social-links", Icon: Share2 },
  { key: "website",         label: "Add your website", href: "/business-profile?focus=contact-details", Icon: Globe },
  { key: "twoQuotes",       label: "Send 2 quotes to buyers", href: "/quotes", Icon: Send },
  { key: "yearEstablished", label: "Add the year you were established", href: "/business-profile?focus=year-established", Icon: Calendar },
  { key: "employeeCount",   label: "Add your team size", href: "/business-profile?focus=employees", Icon: Users },
  { key: "annualTurnover",  label: "Add your annual turnover", href: "/business-profile?focus=turnover", Icon: IndianRupee },
  // The Capacity bands, the field the score reads (SH-049), not Detailed information's Monthly Capacity.
  { key: "capacity",        label: "State your production capacity", href: "/business-profile?focus=capacity", Icon: Factory },
] as const satisfies ReadonlyArray<{ key: keyof typeof PROFILE_SCORE_WEIGHTS; label: string; href: string; Icon: LucideIcon }>;

/**
 * One tile in the completion grid. Extracted so the twelve looped tiles and the
 * full-width "Add Number of Employees" tile can never drift apart visually.
 *
 * Every desktop treatment here sits behind `lg:` on purpose: the mobile layout
 * was signed off as-is, so widening the page must not move a pixel below
 * 1024px. Desktop gets the taller box, larger label, hover lift and a keyboard
 * focus ring; mobile keeps the exact tile it already had.
 *
 * `wide` is for the single tile that spans the full grid row. Stacked icon over
 * label reads as a void when the box is 1100px across, so at desktop that one
 * lays its icon and label out on a single line instead.
 */
const ScoreTile = ({
  label,
  href,
  Icon,
  done = false,
  unknown = false,
  waiting = 0,
  wide = false,
  className = "",
}: {
  label: string;
  href: string;
  Icon: LucideIcon;
  /** Whether this vendor has satisfied the signal behind the tile. */
  done?: boolean;
  /** The checks couldn't be read (loading or failed): no badge, never "Missing" (SH-045). */
  unknown?: boolean;
  /** How many uploads would meet this signal once Cosora approves them (SH-046). */
  waiting?: number;
  wide?: boolean;
  className?: string;
}) => (
  <motion.div variants={listItem} className={className}>
    <Link
      to={href}
      className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div
        className={`relative flex min-h-[110px] flex-col items-center justify-center gap-3 rounded-2xl bg-muted/60 p-4 text-center transition-[background-color,box-shadow,transform] duration-200 hover:bg-muted lg:gap-4 lg:p-5 lg:hover:-translate-y-0.5 lg:hover:shadow-md lg:active:translate-y-0 ${
          wide ? "lg:min-h-[110px] lg:flex-row lg:gap-3" : "lg:min-h-[150px]"
        }`}
      >
        {/* Badge: a green tick for a completed task, "Missing" for one that is
            genuinely outstanding. */}
        {unknown ? null : done ? (
          <span
            aria-label="Completed"
            className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-white lg:right-3 lg:top-3"
          >
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        ) : waiting > 0 ? (
          <span
            title={`${waiting} waiting for Cosora's review`}
            className="absolute right-2 top-2 rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-bold text-white lg:right-3 lg:top-3 lg:text-[10px]"
          >
            In review
          </span>
        ) : (
          <span className="absolute right-2 top-2 rounded-full bg-red-500 px-2 py-0.5 text-[9px] font-bold text-white lg:right-3 lg:top-3 lg:text-[10px]">
            Missing
          </span>
        )}

        {/* Icon */}
        <Icon
          className={`h-8 w-8 shrink-0 lg:h-9 lg:w-9 ${done ? "text-green-600" : "text-muted-foreground"}`}
          strokeWidth={1.5}
        />

        {/* Label */}
        <p className="text-xs font-medium leading-snug text-foreground lg:text-sm">
          {label}
        </p>
      </div>
    </Link>
  </motion.div>
);

const BusinessProfileScorePage = () => {
  // Opened from a link or a new tab, Back goes to Seller Home instead of leaving the app (SH-052).
  const back = useStepBack("/seller-home");
  const reduced = useReducedMotion();
  const { score, checks, isLoading, isError, hasVendorRow, waiting, retry } = useProfileScoreState();
  // Without the seller's own rows nothing is known: no tile says "Missing" and no count is shown (SH-045).
  const unknown = !hasVendorRow;

  // Derived from the real checks, not from counting literals in the array above; what is in review isn't missing.
  const missingCount = unknown ? 0 : scoreItems.filter((item) => !checks[item.key] && !waiting[item.key]).length;

  // Rating label + colours track the score so the header never contradicts it.
  const rating =
    score == null
      ? { label: "–", text: "text-muted-foreground", bar: "bg-muted" }
      : score < 40
      ? { label: "Poor", text: "text-red-500", bar: "bg-red-500" }
      : score < 70
      ? { label: "Average", text: "text-amber-500", bar: "bg-amber-500" }
      : { label: "Good", text: "text-green-600", bar: "bg-green-500" };

  return (
    <DashboardLayout>
      {/* Mobile keeps the signed-off 512px column. Desktop widens to 1152px and
          the two blocks below reflow into the space rather than being stretched
          into it: the score becomes a horizontal summary band, the tiles go
          from 2 columns to 4. */}
      <motion.div
        className="mx-auto max-w-lg space-y-4 pb-8 lg:max-w-6xl lg:space-y-6"
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
      >

        {/* Header */}
        <motion.div variants={section} className="flex items-center gap-3 py-1">
          <motion.button
            whileTap={TAP}
            transition={TAP_T}
            onClick={back}
            aria-label="Back"
            className="-ml-1 rounded-full p-2.5 transition-colors hover:bg-muted"
          >
            <ArrowLeft className="h-5 w-5 text-foreground" />
          </motion.button>
          <h1 className="text-base font-semibold text-foreground lg:text-xl">
            Business Profile Score
          </h1>
        </motion.div>

        {/* Score summary */}
        <motion.div
          variants={section}
          className="space-y-1.5 lg:flex lg:items-center lg:gap-10 lg:space-y-0 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-6"
        >
          {/* Score + rating label. Reversed at desktop so the number leads.
              While the vendor's own rows are still loading this shows a
              skeleton: any number here would be invented, which is exactly how
              a real vendor used to see the DEFAULT_PROFILE_SCORE of 45%. */}
          <div className="flex items-center justify-between lg:shrink-0 lg:flex-col-reverse lg:items-start lg:justify-start lg:gap-1">
            {isLoading ? (
              <>
                <span className="h-4 w-16 animate-pulse rounded bg-muted lg:h-5" />
                <span className="h-4 w-12 animate-pulse rounded bg-muted lg:h-12 lg:w-24" />
              </>
            ) : (
              <>
                <span className={`text-sm font-semibold ${rating.text} lg:text-base`}>{rating.label}</span>
                <span className="text-sm font-bold text-foreground lg:text-5xl lg:leading-none lg:tracking-tight">{score == null ? "–" : `${score}%`}</span>
              </>
            )}
          </div>

          {/* Bar + copy. Grouped so they can sit beside the score at desktop;
              the inner space-y matches the outer one, so mobile spacing is
              unchanged. */}
          <div className="space-y-1.5 lg:flex-1 lg:space-y-2.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted lg:h-2.5">
              <motion.div
                className={`h-full rounded-full ${rating.bar}`}
                initial={{ width: 0 }}
                animate={{ width: `${score ?? 0}%` }}
                transition={{ duration: 0.8, delay: 0.1 }}
              />
            </div>
            <p className="text-xs text-muted-foreground lg:text-sm">
              Complete the options below to increase your profile score and reach out to more customers.
            </p>
            {missingCount > 0 && (
              <p className="hidden text-sm text-muted-foreground lg:block">
                <span className="font-semibold text-foreground">{missingCount} essential details</span> are still missing from your profile.
              </p>
            )}
          </div>
        </motion.div>

        {isError && (
          <motion.div variants={section} role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Your score couldn't be loaded</p>
            <p className="mt-1 text-xs text-amber-800">Your profile is unchanged. Try again before editing anything.</p>
            <button onClick={retry} className="mt-2 rounded-lg bg-white px-3 py-1.5 text-xs font-bold ring-1 ring-amber-300">Try again</button>
          </motion.div>
        )}

        {/* Task grid: 2 columns on mobile, 3 from 1024px, 4 from 1280px.
            Fifteen signals now, so the 3-column desktop layout divides evenly
            (5 rows) while 2 and 4 columns end one short — accepted rather than
            padded, since a filler tile would be a task that does not exist.
            The full-width "employees" tile is gone: it existed only to make
            12 + 1 fill evenly. */}
        <motion.div
          variants={listContainer}
          className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4 xl:grid-cols-4"
        >
          {scoreItems.map((item) => (
            <ScoreTile
              key={item.key}
              label={item.label}
              href={item.href}
              Icon={item.Icon}
              done={checks[item.key]}
              unknown={unknown}
              waiting={waiting[item.key] ?? 0}
            />
          ))}

        </motion.div>

      </motion.div>
    </DashboardLayout>
  );
};

export default BusinessProfileScorePage;
