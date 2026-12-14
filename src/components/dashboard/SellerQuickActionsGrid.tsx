import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { logEngagement, type CtaName } from "@/lib/queries/engagement";
import {
  Building2,
  Megaphone,
  Package,
  Star,
  FileText,
  Globe,
  Share2,
  HelpCircle,
  Camera,
  Mail,
  Video,
  Upload,
  Check,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface QuickActionItem {
  name: string;
  icon: React.ElementType;
  href: string;
  color: string;
  bgColor: string;
  badge?: string;
  badgeVariant?: "default" | "secondary" | "destructive" | "outline";
  /** A profile-score task this tile completes: it shows a tick once done (SH-024). */
  doneKey?: "website" | "email";
}

// Every tile in the seller blue (2026-12-12, seller feature test): twelve hues (purple, rose, cyan, pink…) read as
// clip art beside the rest of the seller side.
const primaryActions: QuickActionItem[] = [
  { name: "Business Profile", icon: Building2, href: "/business-profile", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  { name: "Advertise", icon: Megaphone, href: "/advertisements", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  { name: "Add Products", icon: Package, href: "/upload", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  { name: "Reviews", icon: Star, href: "/reviews", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
];

const secondaryActions: QuickActionItem[] = [
  { name: "My Quotes", icon: FileText, href: "/quotes", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  // Website and email are both fields of Business Profile's Contact Details
  // section, not My Store — `?focus=` scrolls to and highlights it, the same
  // deep link the Profile Score checklist uses for these two tasks.
  { name: "Add Website", icon: Globe, href: "/business-profile?focus=contact-details", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10", doneKey: "website" },
  { name: "Add Social Links", icon: Share2, href: "/add-social-links", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  // No "FREE" badge (review L-78): every action here is included, so it singled one out for nothing.
  { name: "Upload Catalogue", icon: Upload, href: "/upload-catalogue", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
];

const tertiaryActions: QuickActionItem[] = [
  { name: "Help/Connect", icon: HelpCircle, href: "/help", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  { name: "Photo Studio", icon: Camera, href: "/cosora-studio", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
  { name: "Add Email", icon: Mail, href: "/business-profile?focus=contact-details", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10", doneKey: "email" },
  { name: "Video Closeup", icon: Video, href: "/upload-video", color: "text-brand-vendor", bgColor: "bg-brand-vendor/10" },
];

// Which quick actions are worth reporting as a CTA. Keyed by the visible name
// so a new tile is opted IN deliberately rather than silently tracked.
const TRACKED_ACTIONS: Record<string, CtaName> = {
  "Add Products": "add_product",
};

type DoneMap = Partial<Record<NonNullable<QuickActionItem["doneKey"]>, boolean>>;

const QuickActionButton = ({ item, index, done }: { item: QuickActionItem; index: number; done: DoneMap }) => {
  const isDone = item.doneKey ? Boolean(done[item.doneKey]) : undefined;
  const Icon = item.icon;
  const { user } = useAuth();
  const cta = TRACKED_ACTIONS[item.name];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
    >
      <Link
        to={item.href}
        onClick={cta ? () => void logEngagement({ eventType: "cta_click", ctaName: cta, vendorId: user?.id }) : undefined}
        data-done={isDone === undefined ? undefined : isDone ? "true" : "false"}
        className="group flex flex-col items-center gap-2 rounded-xl px-1 py-3 transition-all hover:bg-muted/50 sm:p-4"
      >
        <div className="relative">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.bgColor} bg-gradient-to-br from-white/60 to-transparent ring-1 ring-inset ring-brand-vendor/10 transition-transform group-hover:scale-110 group-hover:shadow-[0_8px_18px_-10px_rgb(var(--brand-vendor)/0.8)] sm:h-14 sm:w-14`}
          >
            <Icon className={`h-5 w-5 sm:h-6 sm:w-6 ${item.color}`} />
          </div>
          {isDone && (
            <span aria-label="Done" className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-success text-white">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          )}
          {item.badge && (
            <Badge
              variant={item.badgeVariant}
              className="absolute -right-2 -top-1 px-1.5 py-0 text-[10px]"
            >
              {item.badge}
            </Badge>
          )}
        </div>
        <span className="text-center text-xs font-medium leading-tight text-muted-foreground group-hover:text-foreground sm:text-sm">
          {item.name}
        </span>
      </Link>
    </motion.div>
  );
};

export const SellerQuickActionsGrid = ({ done = {} }: { done?: DoneMap }) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5, delay: 0.2 }}
      className="seller-card space-y-4 p-4 sm:p-6 xl:grid xl:grid-cols-6 xl:gap-4 xl:space-y-0"
    >
      {/* Three rows of four, split by divider rules, up to 1280px. Past that the
          card is wide enough that four-across strands each tile in ~270px of
          empty space, so the groups collapse via `xl:contents` into a single
          6-across grid (12 actions = exactly 2 full rows) and the dividers,
          which no longer separate anything, drop out. `contents` reflows
          without duplicating tiles or reordering the DOM.

          Deliberately xl and not lg: at 1024 the card is only ~672px inside its
          padding, so six columns would cut each tile to ~98px and wrap labels
          like "Add Social Links" onto three lines. Four-across holds 156px
          there — wider than the six-across tile would be even at 1280. */}
      <div className="grid grid-cols-4 gap-2 sm:gap-4 xl:contents">
        {primaryActions.map((item, index) => (
          <QuickActionButton key={item.name} item={item} index={index} done={done} />
        ))}
      </div>
      <div className="h-px bg-gradient-to-r from-transparent via-brand-vendor/15 to-transparent xl:hidden" />
      <div className="grid grid-cols-4 gap-2 sm:gap-4 xl:contents">
        {secondaryActions.map((item, index) => (
          <QuickActionButton key={item.name} item={item} index={index + 4} done={done} />
        ))}
      </div>
      <div className="h-px bg-gradient-to-r from-transparent via-brand-vendor/15 to-transparent xl:hidden" />
      <div className="grid grid-cols-4 gap-2 sm:gap-4 xl:contents">
        {tertiaryActions.map((item, index) => (
          <QuickActionButton key={item.name} item={item} index={index + 8} done={done} />
        ))}
      </div>

    </motion.div>
  );
};
