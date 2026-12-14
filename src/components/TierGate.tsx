import { lazy, useEffect, useRef, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AlertCircle, Loader2 } from "lucide-react";
import { SellerLoader, sellerRouteContext } from "@/components/vendor/SellerLoader";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { useAuth } from "@/contexts/AuthContext";
import { useVendorEntitlements, type EntitlementFeature } from "@/lib/queries/entitlements";

// The seller frame, for the loading and error states: it was in every visit's first script (phone speed, 2026-12-01).
// The pages this gate guards load it anyway.
const DashboardLayout = lazy(() => import("@/components/layout/DashboardLayout").then((m) => ({ default: m.DashboardLayout })));

// What a vendor reads when a page isn't part of their plan (or isn't open to them yet).
const NOT_YOURS: Record<EntitlementFeature, { title: string; description: string }> = {
  lead_alerts: {
    title: "Lead alerts come with a paid plan",
    description: "Choose Basic or above to be told when a buyer's requirement suits what you sell.",
  },
  crm: { title: "The CRM comes with Silver and above", description: "Choose a plan that includes it to manage your leads here." },
  account_manager: { title: "An account manager comes with Silver and above", description: "Choose a plan that includes one." },
  international: { title: "Overseas requirements come with Gold and VIP", description: "Choose a plan that includes them." },
  realtime_alerts: { title: "Instant alerts come with Silver and above", description: "Choose a plan that includes them." },
  crm_pipeline: {
    title: "The CRM comes with Silver, Gold and VIP",
    description: "Choose one of them to keep track of the buyers you are working with.",
  },
  crm_analytics: {
    title: "CRM analytics come with Gold and VIP",
    description: "Choose Gold or VIP to see how your leads turn into orders.",
  },
  visibility_page: {
    title: "Visibility comes with a paid plan",
    description: "Choose Basic or above to see where your plan places your products and how often buyers see them.",
  },
  am_page: {
    title: "An account manager comes with Silver, Gold and VIP",
    description: "Choose one of them to have Cosora's account team look after you.",
  },
  overseas_leads: {
    title: "Overseas requirements come with Gold and VIP",
    description: "Choose Gold or VIP to see and quote on requirements from buyers outside India.",
  },
};

/**
 * A route that belongs to a plan (subscriptions P6). The page renders only when the
 * database says the feature is this vendor's: the plan in force includes it and its
 * switch lists them. Anyone else is sent to the plans with a line saying why.
 *
 * This is navigation, not protection. Each page's data is refused by the database for a
 * vendor it doesn't belong to, whatever the browser shows.
 */
export function TierGate({ feature, children }: { feature: EntitlementFeature; children: ReactNode }) {
  const { user, loading } = useAuth();
  const { data, isLoading, isError, refetch, isFetching } = useVendorEntitlements(user?.id);
  const allowed = Boolean(data?.features?.[feature]);
  const settled = !loading && Boolean(user) && !isLoading;
  const told = useRef(false);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!settled || allowed || isError || told.current) return;
    told.current = true;
    toast(NOT_YOURS[feature].title, { description: NOT_YOURS[feature].description });
  }, [settled, allowed, isError, feature]);

  if (loading || (user && isLoading)) {
    return (
      <DashboardLayout>
        <SellerLoader context={sellerRouteContext(pathname)} />
      </DashboardLayout>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  // A failed check is not "not on your plan": a Gold seller's /crm used to become the plans page whenever the read
  // failed under load (SH-032). Say so, and offer the read again.
  if (isError && !data) {
    return (
      <DashboardLayout>
        <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
          <AlertCircle className="h-8 w-8 text-muted-foreground" />
          <p className="text-base font-semibold text-foreground">We couldn't check your plan</p>
          <p className="text-sm text-muted-foreground">This page depends on your plan. Check your connection and try again.</p>
          <Button onClick={() => void refetch()} disabled={isFetching}>
            {isFetching && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Retry
          </Button>
        </div>
      </DashboardLayout>
    );
  }
  if (!allowed) return <Navigate to="/subscription#plans" replace />;
  return <>{children}</>;
}
