import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

/**
 * Sample sellers (Mitra, 2026-11-24, option 1; migration 20261124120000): 28 stores that show how Cosora looks. They
 * take chats and requests like any seller (2026-12-02, migration 20261202130000), and nobody answers; buyers can
 * review them too (2026-12-03, migration 20261203090000). They have no phone number, so Call opens the chat. The app
 * reads their ids once per visit (`sample_vendor_ids()`) to label their cards and pages.
 * An unknown answer (loading, or before the migration) is "not a sample": nothing real is hidden.
 */
export const SAMPLE_IDS_QUERY = {
  queryKey: ["sample_vendor_ids"] as const,
  staleTime: 60 * 60 * 1000,
  queryFn: async (): Promise<string[]> => {
    const { data, error } = await supabase.rpc("sample_vendor_ids" as never);
    if (error) return [];
    return Array.isArray(data) ? (data as string[]) : [];
  },
};

export function useSampleVendorIds(): ReadonlySet<string> {
  const { data } = useQuery(SAMPLE_IDS_QUERY);
  return useMemo(() => new Set(data ?? []), [data]);
}

/** The same answer, or null until it is known: for a page that says something different once it is sure. */
export function useSampleVendorCheck(vendorId: string | null | undefined): boolean | null {
  const { data } = useQuery(SAMPLE_IDS_QUERY);
  return vendorId && data ? data.includes(vendorId) : null;
}

export function useIsSampleVendor(vendorId: string | null | undefined): boolean {
  const ids = useSampleVendorIds();
  return Boolean(vendorId) && ids.has(vendorId as string);
}

/**
 * Whether the app labels sample sellers and their listings. Off while Cosora isn't open to customers (Mitra,
 * 2026-11-24: "remove the sample listing from all the 280 posts ... will show how it will actually look"), so testers
 * see the site as a customer will. Every sample must be removed before launch (ToDo.md, securityflags.md); true puts
 * the labels back.
 */
export const SAMPLES_LABELLED = false;

/** A sample seller's card shows the sample tag in place of Call Now only while samples are labelled. */
export function useShowsSampleTag(vendorId: string | null | undefined): boolean {
  // A constant, so the hook below always runs or never does. Off, a card doesn't subscribe to the list at all: every
  // card on a page did, and all were drawn again when it arrived (phone speed, 2026-12-01).
  if (!SAMPLES_LABELLED) return false;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useIsSampleVendor(vendorId);
}
