import { useState } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/lib/toast";
import BuyerShell from "@/components/buyer/BuyerShell";
import { PhoneSheet, PhoneSheetBody, PhoneSheetFooter, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useSaved,
  useSavedSync,
  retrySaved,
  createFolder,
  folderSaved,
  renameFolder,
  deleteFolder,
  folderCover,
  folderProducts,
  ALL_SAVES_ID,
  type Folder,
} from "@/lib/savedStore";
import { BadgeCheck, BookmarkCheck, FolderPlus, MoreVertical, Pencil, Trash2, Share2, Images, Play } from "lucide-react";
import BrandAvatar from "@/components/buyer/BrandAvatar";
import { useSavedVendors, useToggleSavedVendor } from "@/lib/queries/savedVendors";
import VideoCloseUpsViewer from "@/components/buyer/VideoCloseUpsViewer";
import { useAuth } from "@/contexts/AuthContext";
import { onThumbError, useSavedVideoCloseUps } from "@/lib/queries/videos";
import { cdnUrl } from "@/lib/imageCdn";
import { CdnImg } from "@/components/CdnImg";


/**
 * Signed out, reading, a failed read and the real list are four different screens (2026-11-19, review M-20): a page
 * that was still loading said "This collection no longer exists".
 */
export function SavedSyncGate({ children }: { children: React.ReactNode }) {
  const sync = useSavedSync();
  const { user, loading } = useAuth();
  // "local" while signed in is the moment before StoreSync hands the store this account: still loading.
  if (loading || (user && (sync === "loading" || sync === "local"))) {
    return <p className="py-16 text-center text-sm text-gray-400" role="status" aria-busy="true">Loading your saves…</p>;
  }
  if (user && sync === "error") {
    return (
      <div className="py-16 text-center" role="alert">
        <p className="text-sm text-gray-600">Couldn't load your saves.</p>
        <p className="mt-1 text-xs text-gray-400">Nothing was removed. Check your connection and try again.</p>
        <button onClick={retrySaved} className="mt-4 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white">Retry</button>
      </div>
    );
  }
  return <>{children}</>;
}

function SignedOutNote() {
  const { user, loading } = useAuth();
  if (loading || user) return null;
  return (
    <p className="mb-4 rounded-xl bg-gray-50 px-4 py-3 text-xs text-gray-500">
      These saves are kept in this browser only.{" "}
      <Link to="/login" className="font-semibold text-brand-buyer hover:underline">Sign in</Link> to keep them on your account.
    </p>
  );
}

/** Sellers saved from their store page (Mitra, 2026-11-19, review M-16). Hidden when there are none. */
function SavedSellers() {
  const { vendors, signedIn, isLoading, isError, refetch } = useSavedVendors();
  const toggle = useToggleSavedVendor();
  if (!signedIn) return null;
  if (isLoading) return null;
  if (isError) {
    return (
      <p className="mb-6 text-xs text-gray-500" role="alert">
        Couldn't load your saved sellers.{" "}
        <button onClick={refetch} className="font-semibold text-brand-buyer hover:underline">Retry</button>
      </p>
    );
  }
  if (vendors.length === 0) return null;
  return (
    <section className="mb-6" aria-labelledby="saved-sellers-heading">
      <p id="saved-sellers-heading" className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-3">
        Sellers <span className="text-gray-300">· {vendors.length}</span>
      </p>
      <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {vendors.map((v) => (
          <div key={v.id} className="flex items-center gap-3 px-3 py-2.5">
            <Link to={`/vendor/${v.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <BrandAvatar name={v.name} logo={v.logo} className="h-10 w-10 shrink-0 text-xs" />
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-bold text-gray-900">
                  <span className="truncate" data-no-translate>{v.name}</span>
                  {v.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-brand-buyer" aria-label="TrustedSEAL" />}
                </span>
                {v.city && <span className="block truncate text-[11px] text-gray-500">{v.city}</span>}
              </span>
            </Link>
            <button
              onClick={() => void toggle(v.id, false, v.name)}
              aria-label={`Remove ${v.name} from My Saves`}
              className="shrink-0 p-1.5 text-brand-buyer"
            >
              <BookmarkCheck className="h-5 w-5 fill-brand-buyer/15" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The folder's products as links anyone can open: the folder's own address works for its owner only. */
function folderAsText(folder: Folder, products: { id: string; name: string }[]): string {
  return [folder.name, ...products.map((p) => `${p.name}: ${window.location.origin}/product/${p.id}`)].join("\n");
}

function FolderCard({ folder }: { folder: Folder }) {
  const saved = useSaved();
  const cover = folderCover(saved, folder);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(folder.name);

  return (
    <div className="group relative">
      <Link to={`/saved/${folder.id}`} className="block w-full text-left">
        <div className="relative aspect-square rounded-2xl overflow-hidden bg-gray-100 border border-gray-200">
          {cover ? (
            <img src={cdnUrl(cover)} alt={folder.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-300">
              <Images className="w-8 h-8" />
            </div>
          )}
        </div>
        <p className="mt-2 text-sm font-bold text-gray-900 truncate">{folder.name}</p>
        <p className="text-xs text-gray-500">{folder.productIds.length === 1 ? "1 item" : `${folder.productIds.length} items`}</p>
      </Link>

      {/* 3-dot folder options (not shown for the permanent All Saves folder) */}
      {folder.id !== ALL_SAVES_ID && (
        <div className="absolute top-2 right-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="w-8 h-8 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center text-gray-600 shadow-sm focus:outline-none"
              aria-label="Folder options"
            >
              <MoreVertical className="w-4 h-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onClick={() => { setName(folder.name); setRenaming(true); }} className="gap-2 text-sm">
                <Pencil className="w-4 h-4" /> Rename Folder
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setDeleting(true)}
                className="gap-2 text-sm text-brand-buyer focus:text-brand-buyer"
              >
                <Trash2 className="w-4 h-4" /> Delete Folder
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  const products = folderProducts(saved, folder.id);
                  if (products.length === 0) { toast("This folder is empty", { description: "Save a product to it first." }); return; }
                  void navigator.clipboard?.writeText(folderAsText(folder, products)).then(
                    () => toast.success("Product links copied", { description: "Paste them in a message to share this folder." }),
                    () => toast.error("Couldn't copy the links"),
                  );
                }}
                className="gap-2 text-sm"
              >
                <Share2 className="w-4 h-4" /> Share
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Asked first (buyer check, 2026-12-22): one tap in a small menu deleted a folder for good. */}
      <ConfirmDialog
        open={deleting}
        title="Delete this folder?"
        body="The products in it stay in All Saves."
        confirmLabel="Delete"
        onConfirm={() => { setDeleting(false); void deleteFolder(folder.id).then((ok) => { if (ok) toast(`Deleted "${folder.name}"`); }); }}
        onCancel={() => setDeleting(false)}
      />

      {/* Rename dialog */}
      <PhoneSheet open={renaming} onOpenChange={setRenaming} backCloses noDescription dialogClassName="max-w-sm">
        <PhoneSheetHeader title="Rename Folder" />
        <PhoneSheetBody>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { void renameFolder(folder.id, name).then((ok) => { if (ok) toast.success("Folder renamed"); }); setRenaming(false); } }}
            className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-buyer"
            placeholder="Folder name"
          />
        </PhoneSheetBody>
        <PhoneSheetFooter>
          <button onClick={() => setRenaming(false)} className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700">Cancel</button>
          <button onClick={() => { void renameFolder(folder.id, name).then((ok) => { if (ok) toast.success("Folder renamed"); }); setRenaming(false); }} className="px-5 py-2 rounded-xl bg-brand-buyer text-white text-sm font-bold">Save</button>
        </PhoneSheetFooter>
      </PhoneSheet>
    </div>
  );
}

/**
 * The video close-ups the buyer saved (saved_videos), newest first; tapping one opens the reel on it
 * (2026-10-16: Save in the reel wrote a row no page ever listed). Hidden when there are none.
 */
function SavedVideos() {
  const { user } = useAuth();
  const { data: videos = [] } = useSavedVideoCloseUps(user?.id);
  // The list the reel opened with, frozen while it's open: unsaving inside it refetches this query.
  const [open, setOpen] = useState<{ list: typeof videos; index: number } | null>(null);
  // Kept mounted after closing, shut through isOpen: unmounting it as the way to close never let it drop its
  // history entry, so the next back press did nothing (2026-10-17).
  const [showing, setShowing] = useState(false);
  if (!videos.length && !open) return null;
  return (
    <section className={videos.length ? "mb-6" : undefined} aria-labelledby={videos.length ? "saved-videos-heading" : undefined}>
      {videos.length > 0 && (<>
      <p id="saved-videos-heading" className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-3">
        Saved videos <span className="text-gray-300">· {videos.length}</span>
      </p>
      <div className="flex gap-3 overflow-x-auto scrollbar-hide -mx-4 px-4 pb-1">
        {videos.map((v, i) => (
          <button
            key={v.id}
            type="button"
            onClick={() => { setOpen({ list: videos, index: i }); setShowing(true); }}
            aria-label={`Play ${v.brandLine} by ${v.brandName}`}
            data-testid="saved-video"
            className="relative shrink-0 w-28 aspect-[9/16] rounded-2xl overflow-hidden bg-gray-100 text-left"
          >
            <CdnImg src={v.thumbnail} alt="" loading="lazy" onError={onThumbError} className="absolute inset-0 w-full h-full object-cover" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <Play className="absolute top-2 right-2 w-4 h-4 text-white fill-white" />
            <span className="absolute bottom-2 left-2 right-2">
              <span className="block text-[11px] font-semibold text-white truncate">{v.brandLine}</span>
              <span className="block text-[10px] text-white/80 truncate">{v.brandName}</span>
            </span>
          </button>
        ))}
      </div>
      </>)}
      {open && (
        <VideoCloseUpsViewer
          videos={open.list}
          initialIndex={open.index}
          isOpen={showing}
          onClose={() => setShowing(false)}
          // Every video here is saved: shown so from the first frame, not after the reel loads it.
          knownSaved={new Set(open.list.map((v) => v.id))}
        />
      )}
    </section>
  );
}

const SavedCollections = () => {
  const saved = useSaved();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  const submitCreate = () => {
    if (!name.trim()) return;
    const before = saved.folders;
    const id = createFolder(name);
    // An existing name: createFolder has said that folder is being used.
    if (!before.some((f) => f.id === id)) void folderSaved(id).then((ok) => { if (ok) toast.success("Folder created"); });
    setName("");
    setCreating(false);
  };

  return (
    <BuyerShell>
      <div className="max-w-2xl mx-auto px-4 pt-3 pb-24">
        <h1 className="text-lg font-bold text-gray-900 mb-3">My Saves</h1>

        <SavedSellers />

        <SavedVideos />

        <SavedSyncGate>
        <SignedOutNote />

        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Your Folders</p>
          <button
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-buyer hover:bg-brand-buyer/90 px-3.5 py-2 text-xs font-bold text-white transition-colors active:scale-95"
          >
            <FolderPlus className="w-3.5 h-3.5" /> New Folder
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {saved.folders.map((folder) => <FolderCard key={folder.id} folder={folder} />)}
        </div>
        </SavedSyncGate>
      </div>

      {/* Create New Folder */}
      <PhoneSheet open={creating} onOpenChange={setCreating} backCloses noDescription dialogClassName="max-w-sm">
        <PhoneSheetHeader title="Create New Folder" />
        <PhoneSheetBody>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitCreate(); }}
            placeholder="Folder name"
            className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-buyer"
          />
        </PhoneSheetBody>
        <PhoneSheetFooter>
          <button onClick={() => { setCreating(false); setName(""); }} className="px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700">Cancel</button>
          <button onClick={submitCreate} className="px-5 py-2 rounded-xl bg-brand-buyer text-white text-sm font-bold">Create</button>
        </PhoneSheetFooter>
      </PhoneSheet>
    </BuyerShell>
  );
};

export default SavedCollections;
