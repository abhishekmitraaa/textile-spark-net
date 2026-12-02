import { Ruler } from "lucide-react";
import { PhoneSheet, PhoneSheetBody, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import { cn } from "@/lib/utils";
import type { SizeChart } from "@/data/sizeCharts";

/**
 * The measurement chart for a listing's garment type (data/sizeCharts.ts), with the sizes this vendor offers
 * marked (2026-10-17: a buyer saw "32B" or "UK 7" with no way to know what it means). A bottom sheet on a phone,
 * a dialog on a wide screen (<PhoneSheet>), like the share sheet.
 */
export default function SizeChartSheet({
  chart,
  offered,
  open,
  onOpenChange,
}: {
  chart: SizeChart;
  /** The listing's sizes, to mark in the chart. */
  offered: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const offeredSet = new Set(offered);
  return (
    <PhoneSheet data-testid="size-chart" open={open} onOpenChange={onOpenChange} dialogClassName="max-w-lg">
      <PhoneSheetHeader
        close
        title={<span className="flex items-center gap-2"><Ruler className="h-4 w-4 shrink-0 text-brand-buyer" /> Size chart: {chart.title}</span>}
        description={chart.howTo}
      />
      <PhoneSheetBody className="pb-5">
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                {chart.columns.map((c) => (
                  <th key={c} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.rows.map((r) => {
                // A bra listed as "32B" marks the band row "32".
                const mine = offeredSet.has(r[0]) || offered.some((o) => o.startsWith(r[0]) && /^[A-F]{1,2}$/.test(o.slice(r[0].length)));
                return (
                  <tr key={r.join("|")} data-offered={mine ? "true" : undefined} className={cn("border-t border-gray-100", mine ? "bg-brand-buyer/5 font-semibold text-gray-900" : "text-gray-700")}>
                    {r.map((cell, i) => (
                      <td key={i} className="whitespace-nowrap px-3 py-2 tabular-nums">{cell}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="pt-3 text-[11px] text-gray-500">
          {offered.length > 0 ? "Highlighted: the sizes this seller offers. " : ""}
          A guide to standard sizes; garments can run differently, so ask the seller for exact measurements.
        </p>
      </PhoneSheetBody>
    </PhoneSheet>
  );
}
