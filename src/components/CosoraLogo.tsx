import logo from "@/assets/Buyer/logos/cosora-wordmark.webp";
import { cn } from "@/lib/utils";

// The wordmark alone, cropped from the 500×500 source PNG (src/assets/Buyer/logos/Cosoralogo.png) in one flat red with
// the source's own edges: 5 KB instead of 65 KB on nearly every page (phone speed, 2026-12-01).
const W = 420, H = 86;

interface CosoraLogoProps {
  /** Rendered wordmark height in px (the crop box height). */
  height?: number;
  /** "brand" = the source red; "white" = inverted to white for dark backgrounds. */
  variant?: "brand" | "white";
  className?: string;
  onClick?: () => void;
}

/**
 * Cosora brand wordmark. Single source of truth for the logo across the buyer
 * app, landing page and registration flow. Use `variant="white"` on dark/coloured
 * backgrounds (it inverts the red source to white via a CSS filter).
 */
export default function CosoraLogo({ height = 24, variant = "brand", className, onClick }: CosoraLogoProps) {
  const width = (W * height) / H;
  return (
    <span
      onClick={onClick}
      role="img"
      aria-label="Cosora"
      className={cn("inline-block overflow-hidden align-middle leading-none", onClick && "cursor-pointer", className)}
      style={{ width, height }}
    >
      <img
        src={logo}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="block max-w-none select-none"
        style={{
          width,
          height,
          filter: variant === "white" ? "brightness(0) invert(1)" : undefined,
        }}
      />
    </span>
  );
}
