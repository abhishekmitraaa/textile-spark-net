import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { cdnUrl } from "@/lib/imageCdn";

/**
 * A large public picture (the product page's gallery) through Bunny's CDN, falling back to Supabase if Bunny can't
 * serve it (src/lib/imageCdn.ts). A URL not on the CDN's allow-list is shown as it is.
 */
export function CdnImg({ src, onError, cdnWidth, ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  /** Through the CDN, ask Bunny Optimizer for a copy this many pixels wide (a 48 px thumbnail needn't be a 1280 px poster). */
  cdnWidth?: number;
}) {
  const cdn = cdnUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const useCdn = cdn !== src && !failed;
  return (
    <img
      {...rest}
      data-cdn-managed=""
      src={useCdn ? (cdnWidth ? `${cdn}?width=${cdnWidth}` : cdn) : src}
      onError={useCdn ? () => setFailed(true) : onError}
    />
  );
}
