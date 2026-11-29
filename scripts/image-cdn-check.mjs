#!/usr/bin/env node
// node scripts/image-cdn-check.mjs — which picture URLs go through Bunny's CDN (src/lib/imageCdn.ts; performance audit
// 2026-11-29, R-1). Only this project's public listing photos, thumbnails, Video Closeups and site pictures; never premises, KYC or
// contract folders, private buckets, other projects or other hosts. Local only: nothing is sent anywhere.
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "image-cdn-check-"));
let fail = 0;
const eq = (name, got, want) => { const ok = got === want; if (!ok) fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${got})`}`); };
try {
  const outfile = path.join(dir, "cdn.mjs");
  await build({ entryPoints: ["src/lib/imageCdn.ts"], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent",
    define: { "import.meta.env.VITE_IMAGE_CDN": "undefined", "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://vxdhhgdfubqedfpwfyrb.supabase.co") } });
  const { cdnUrl, originUrl } = await import(pathToFileURL(outfile).href);
  // The origin follows VITE_SUPABASE_URL (region move): another hosted project is rewritten from its own address, and a
  // local stack build rewrites nothing.
  const other = path.join(dir, "cdn-other.mjs"), local = path.join(dir, "cdn-local.mjs");
  await build({ entryPoints: ["src/lib/imageCdn.ts"], outfile: other, format: "esm", platform: "node", bundle: true, logLevel: "silent",
    define: { "import.meta.env.VITE_IMAGE_CDN": "undefined", "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("https://abcdefghijklmnopqrst.supabase.co/") } });
  await build({ entryPoints: ["src/lib/imageCdn.ts"], outfile: local, format: "esm", platform: "node", bundle: true, logLevel: "silent",
    define: { "import.meta.env.VITE_IMAGE_CDN": "undefined", "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("http://127.0.0.1:54321") } });
  const moved = await import(pathToFileURL(other).href), stack = await import(pathToFileURL(local).href);
  eq("moved project rewritten", moved.cdnUrl("https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/product-images/a/b.jpg"), "https://cosora-img.b-cdn.net/product-images/a/b.jpg");
  eq("moved project: old address stays", moved.cdnUrl("https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/product-images/a/b.jpg"), "https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/product-images/a/b.jpg");
  eq("local stack build rewrites nothing", stack.cdnUrl("http://127.0.0.1:54321/storage/v1/object/public/product-images/a.jpg"), "http://127.0.0.1:54321/storage/v1/object/public/product-images/a.jpg");
  const O = "https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/", C = "https://cosora-img.b-cdn.net/";
  eq("listing photo", cdnUrl(O + "product-images/abc/1700-x.jpg"), C + "product-images/abc/1700-x.jpg");
  eq("thumbnail", cdnUrl(O + "product-thumbs/abc/1700-x.jpg.jpg"), C + "product-thumbs/abc/1700-x.jpg.jpg");
  eq("site picture", cdnUrl(O + "site-content/categories/x.jpg"), C + "site-content/categories/x.jpg");
  eq("video closeup clip", cdnUrl(O + "product-videos/abc/1785-x.mp4"), C + "product-videos/abc/1785-x.mp4");
  eq("video closeup poster", cdnUrl(O + "product-videos/abc/1785-x-thumb.jpg"), C + "product-videos/abc/1785-x-thumb.jpg");
  eq("Bunny Stream URL stays", cdnUrl("https://vz-abc.b-cdn.net/guid/play_480p.mp4"), "https://vz-abc.b-cdn.net/guid/play_480p.mp4");
  eq("blob preview stays", cdnUrl("blob:https://www.cosora.in/1234"), "blob:https://www.cosora.in/1234");
  eq("premises photo stays", cdnUrl(O + "product-images/abc/office/p.jpg"), O + "product-images/abc/office/p.jpg");
  eq("kyc folder stays", cdnUrl(O + "product-images/abc/kyc/p.jpg"), O + "product-images/abc/kyc/p.jpg");
  eq("other bucket stays", cdnUrl(O + "catalogues/abc/c.pdf"), O + "catalogues/abc/c.pdf");
  eq("private bucket stays", cdnUrl(O + "business-docs/abc/kyc/p.pdf"), O + "business-docs/abc/kyc/p.pdf");
  eq("signed URL stays", cdnUrl("https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/sign/rfq-attachments/a.jpg?token=x"), "https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/sign/rfq-attachments/a.jpg?token=x");
  eq("local stack stays", cdnUrl("http://127.0.0.1:54321/storage/v1/object/public/product-images/a.jpg"), "http://127.0.0.1:54321/storage/v1/object/public/product-images/a.jpg");
  eq("bundled asset stays", cdnUrl("/assets/logo.png"), "/assets/logo.png");
  eq("null stays", cdnUrl(null), null);
  eq("back to origin", originUrl(C + "product-images/abc/1700-x.jpg"), O + "product-images/abc/1700-x.jpg");
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
