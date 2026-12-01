import { useNavigate } from "react-router-dom";
import { Flag } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { STORE_MORE_BUTTON } from "./storeMoreButton";

/**
 * The store's 3-dot menu: report this seller (2026-10-02). The report names this account, so a confirmed finding can
 * say whose it was. Loaded, already open, by <StoreMoreButton> on its first tap.
 */
export default function StoreMoreMenu({ vendorId }: { vendorId: string }) {
  const navigate = useNavigate();
  return (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger asChild>
        <button {...STORE_MORE_BUTTON} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() => navigate(/^[0-9a-f-]{36}$/i.test(vendorId) ? `/report-fraud?entity_type=vendor&entity_id=${vendorId}` : "/report-fraud")}
          className="text-destructive focus:text-destructive"
        >
          <Flag className="mr-2 h-4 w-4" /> Report this seller
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
