import { brand } from "@/lib/brand";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "@/lib/toast";
import {
  ArrowLeft, MoreVertical, Pencil, Trash2, Store, Package,
  Sparkles, X, MessageSquarePlus, ChevronRight, AlertCircle, LogIn,
} from "lucide-react";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { useMyReviews, useReviewMutations, type MyReviewItem } from "@/lib/queries/reviews";
import { StarRating, StarPicker } from "@/components/reviews/StarRating";
import { ReviewPhotoStrip } from "@/components/reviews/ReviewPhotoStrip";
import { ReviewPhotoPicker, type ReviewPhoto } from "@/components/reviews/ReviewPhotoPicker";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage } from "@/lib/errorMessage";
import { useBackCloses } from "@/hooks/useBackCloses";
import { useStepBack } from "@/hooks/useStepBack";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { cdnUrl } from "@/lib/imageCdn";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };
const listContainer = { show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };
const listItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.3 } },
};

const CORAL = brand("buyer");

type ReviewType = "Product" | "Vendor" | "Service";

interface MyReview {
  id: string;
  name: string;
  type: ReviewType;
  subtitle: string;
  image: string | null;
  rating: number;
  date: string;
  text: string;
  photos: string[];
  replyBody: string | null;
  href: string | null;
  unavailable: boolean;
}

// A buyer's real review (vendor, product or service) in this page's display shape.
function mapMyReview(r: MyReviewItem): MyReview {
  return {
    id: r.id,
    name: r.name,
    type: r.kind === "product" ? "Product" : r.kind === "service" ? "Service" : "Vendor",
    subtitle: r.subtitle,
    // Deliberately no placeholder-image fallback: this used to substitute a
    // random picsum photo, which showed a real review of a real product next to
    // an unrelated stock image. A neutral tile is honest; a wrong photo isn't.
    image: r.image,
    rating: r.rating,
    date: new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    text: r.body ?? "",
    photos: r.photos,
    replyBody: r.replyBody,
    href: r.href,
    unavailable: r.unavailable,
  };
}

const TYPE_META: Record<ReviewType, { icon: typeof Store; tint: string }> = {
  Vendor: { icon: Store, tint: "bg-brand-buyer/10 text-brand-buyer" },
  Product: { icon: Package, tint: "bg-blue-50 text-blue-600" },
  Service: { icon: Sparkles, tint: "bg-violet-50 text-violet-600" },
};

const FILTERS: ("All" | ReviewType)[] = ["All", "Vendor", "Product", "Service"];

/** Neutral tile for a review whose subject has no image (or is gone). */
function SubjectThumb({ review, size = "w-11 h-11" }: { review: MyReview; size?: string }) {
  const Icon = TYPE_META[review.type].icon;
  if (review.image) {
    return <img src={cdnUrl(review.image)} alt="" className={`${size} rounded-xl object-cover shrink-0 bg-gray-100`} />;
  }
  return (
    <div className={`${size} rounded-xl shrink-0 bg-gray-100 flex items-center justify-center`}>
      <Icon className="w-4 h-4 text-gray-400" />
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-gray-100 shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-2/5 rounded bg-gray-100" />
          <div className="h-2.5 w-1/4 rounded bg-gray-100" />
          <div className="h-2.5 w-1/3 rounded bg-gray-100" />
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <div className="h-3 w-full rounded bg-gray-100" />
        <div className="h-3 w-3/4 rounded bg-gray-100" />
      </div>
    </div>
  );
}

const MyReviews = () => {
  const navigate = useNavigate();
  // Back and a finished save go back to where the page was opened from, else /profile (review M-48: they pushed
  // /profile, so Back from there came back here, and round again).
  const goBack = useStepBack("/profile");
  const reduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const { data: raw = [], isPending, isError, error, refetch } = useMyReviews();
  const {
    updateReview, removeReview,
    updateProductReview, removeProductReview,
    updateServiceReview, removeServiceReview,
  } = useReviewMutations();
  const [filter, setFilter] = useState<"All" | ReviewType>("All");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Delete asks first (review L-49): one tap in the menu used to delete the review.
  const [confirmDelete, setConfirmDelete] = useState<MyReview | null>(null);
  const [editing, setEditing] = useState<MyReview | null>(null);
  // Back closes the edit sheet and a review's menu (review M-29).
  useBackCloses(editing !== null, () => setEditing(null));
  useBackCloses(menuFor !== null, () => setMenuFor(null));
  const [draftRating, setDraftRating] = useState(5);
  const [draftText, setDraftText] = useState("");
  const [draftPhotos, setDraftPhotos] = useState<ReviewPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  const reviews = useMemo(() => raw.map(mapMyReview), [raw]);

  const visible = useMemo(
    () => (filter === "All" ? reviews : reviews.filter((r) => r.type === filter)),
    [reviews, filter]
  );

  const avg = reviews.length
    ? (reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1)
    : null;

  const openEdit = (r: MyReview) => {
    setEditing(r);
    setDraftRating(r.rating);
    setDraftText(r.text);
    setDraftPhotos(r.photos);
    setMenuFor(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      if (editing.type === "Product") {
        await updateProductReview(editing.id, draftRating, draftText, draftPhotos);
      } else if (editing.type === "Service") {
        await updateServiceReview(editing.id, draftRating, draftText);
      } else {
        await updateReview(editing.id, draftRating, draftText);
      }
      setEditing(null);
      toast.success("Review updated");
    } catch (e) {
      toast.error(errorMessage(e) || "Could not update review");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r: MyReview) => {
    setMenuFor(null);
    try {
      const del = r.type === "Product" ? removeProductReview : r.type === "Service" ? removeServiceReview : removeReview;
      await del(r.id);
      toast.success("Review deleted");
    } catch (e) {
      toast.error(errorMessage(e) || "Could not delete review");
    }
  };

  // Signed out, loading, failed and genuinely-empty are four different things.
  // They used to all render the same "No reviews here yet" copy, which made a
  // broken page indistinguishable from a working one.
  const signedOut = !authLoading && !user;
  const showSkeletons = authLoading || (Boolean(user) && isPending);

  const body = () => {
    if (signedOut) {
      return (
        <div className="mt-16 flex flex-col items-center text-center px-6">
          <div className="w-16 h-16 rounded-full bg-brand-buyer/10 flex items-center justify-center mb-4">
            <LogIn className="w-7 h-7 text-brand-buyer" />
          </div>
          <p className="text-base font-bold text-gray-900">Sign in to see your reviews</p>
          <p className="text-sm text-gray-500 mt-1 max-w-xs">
            Your reviews of vendors, products and services are saved to your account.
          </p>
          <button onClick={() => navigate("/login")}
            className="mt-5 px-5 py-2.5 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: CORAL }}>
            Sign in
          </button>
        </div>
      );
    }

    if (showSkeletons) {
      return (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <SkeletonCard key={i} />)}
        </div>
      );
    }

    if (isError) {
      return (
        <div className="mt-16 flex flex-col items-center text-center px-6">
          <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-4">
            <AlertCircle className="w-7 h-7 text-red-500" />
          </div>
          <p className="text-base font-bold text-gray-900">Couldn't load your reviews</p>
          <p className="text-sm text-gray-500 mt-1 max-w-xs">
            {errorMessage(error) || "Something went wrong. Please try again."}
          </p>
          <button onClick={() => refetch()}
            className="mt-5 px-5 py-2.5 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: CORAL }}>
            Retry
          </button>
        </div>
      );
    }

    if (visible.length === 0) {
      return (
        <div className="mt-16 flex flex-col items-center text-center px-6">
          <div className="w-16 h-16 rounded-full bg-brand-buyer/10 flex items-center justify-center mb-4">
            <MessageSquarePlus className="w-7 h-7 text-brand-buyer" />
          </div>
          <p className="text-base font-bold text-gray-900">No reviews here yet</p>
          <p className="text-sm text-gray-500 mt-1 max-w-xs">
            {filter === "All"
              ? "Once you review vendors, products or services, they'll show up here."
              : `You haven't reviewed any ${filter.toLowerCase()}s yet.`}
          </p>
          <button onClick={() => navigate("/home/new-arrivals")}
            className="mt-5 px-5 py-2.5 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: CORAL }}>
            Explore products
          </button>
        </div>
      );
    }

    return (
      <motion.div variants={reduced ? {} : listContainer} initial="hidden" animate="show" className="space-y-3">
        <AnimatePresence initial={false}>
          {visible.map((r) => {
            const meta = TYPE_META[r.type];
            const Icon = meta.icon;
            return (
              <motion.div
                key={r.id}
                variants={listItem}
                layout
                exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
                className="rounded-2xl border border-gray-200 bg-white p-4"
              >
                <div className="flex items-start gap-3">
                  <SubjectThumb review={r} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className={`text-sm font-bold truncate ${r.unavailable ? "text-gray-400 italic" : "text-gray-900"}`}>
                        {r.name}
                      </p>
                      <span className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${meta.tint}`}>
                        <Icon className="w-2.5 h-2.5" /> {r.type}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 truncate">{r.subtitle}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <StarRating value={r.rating} />
                      <span className="text-[11px] text-gray-400">· {r.date}</span>
                    </div>
                  </div>

                  {/* Kebab menu */}
                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setMenuFor(menuFor === r.id ? null : r.id)}
                      className="p-1.5 -mr-1 text-gray-400 hover:text-gray-700 rounded-lg" aria-label="Options">
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    <AnimatePresence>
                      {menuFor === r.id && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.94, y: -4 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.94, y: -4 }}
                          transition={{ duration: 0.14, ease: E }}
                          className="absolute right-0 top-8 z-10 w-36 rounded-xl border border-gray-200 bg-white shadow-lg overflow-hidden"
                        >
                          <button onClick={() => openEdit(r)}
                            className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                            <Pencil className="w-4 h-4" /> Edit
                          </button>
                          <button onClick={() => { setMenuFor(null); setConfirmDelete(r); }}
                            className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-red-600 hover:bg-red-50 border-t border-gray-100">
                            <Trash2 className="w-4 h-4" /> Delete
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {r.text && <p data-no-translate className="text-sm text-gray-600 leading-relaxed mt-3">{r.text}</p>}

                <ReviewPhotoStrip photos={r.photos} className="mt-3" />

                {r.replyBody && (
                  <div className="mt-3 rounded-lg border-l-2 border-brand-buyer bg-brand-buyer/5 p-2.5">
                    <p className="mb-0.5 text-[11px] font-bold text-brand-buyer">Reply from the seller</p>
                    <p data-no-translate className="text-xs leading-relaxed text-gray-600">{r.replyBody}</p>
                  </div>
                )}

                {r.href && (
                  <Link
                    to={r.href}
                    className="mt-3 inline-flex items-center gap-0.5 text-xs font-semibold text-brand-buyer hover:underline"
                  >
                    View {r.type.toLowerCase()} <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </motion.div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50" onClick={() => setMenuFor(null)}>
      {/* Header */}
      <div className="sticky top-0 z-30 bg-white border-b border-gray-100">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button onClick={() => goBack()} aria-label="Back" className="-ml-1 p-1">
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </button>
          <h1 className="text-base font-bold text-gray-900">My Reviews</h1>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-4 pb-28">
        {/* Summary + filters only make sense once we have data to describe. */}
        {!signedOut && !isError && !showSkeletons && (
          <>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 flex items-center gap-5 mb-4">
              <div className="text-center shrink-0">
                <p className="text-3xl font-extrabold text-gray-900 leading-none">{reviews.length}</p>
                <p className="text-[11px] text-gray-500 mt-1">Reviews written</p>
              </div>
              <div className="w-px self-stretch bg-gray-100" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-extrabold text-gray-900 leading-none">{avg ?? "–"}</span>
                  {avg && <StarRating value={Number(avg)} />}
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5">Average rating you've given to vendors, products &amp; services</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pb-1 mb-3">
              {FILTERS.map((f) => {
                const active = filter === f;
                const count = f === "All" ? reviews.length : reviews.filter((r) => r.type === f).length;
                return (
                  <button key={f} onClick={() => setFilter(f)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                      active ? "text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                    }`}
                    style={active ? { backgroundColor: CORAL } : undefined}>
                    {f === "All" ? "All" : `${f}s`} <span className={active ? "opacity-80" : "text-gray-400"}>{count}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {body()}
      </div>

      {/* Edit sheet */}
      <AnimatePresence>
        {editing && (
          <motion.div
            // Above the phone's bottom menu (z-50, later in the page), which covered Save (buyer check, 2026-12-22).
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setEditing(null)}
          >
            <motion.div
              role="dialog" aria-modal="true" aria-labelledby="edit-review-title"
              className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[90vh] overflow-y-auto"
              initial={reduced ? { opacity: 0 } : { y: "100%" }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { y: "100%" }}
              transition={{ type: "tween", duration: 0.28, ease: E }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h2 id="edit-review-title" className="text-base font-bold text-gray-900">Edit review</h2>
                <button onClick={() => setEditing(null)} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-700">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex items-center gap-3 mb-4">
                <SubjectThumb review={editing} size="w-10 h-10" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">{editing.name}</p>
                  <p className="text-[11px] text-gray-400 truncate">{editing.subtitle}</p>
                </div>
              </div>

              <p className="text-xs font-semibold text-gray-500 mb-1.5">Your rating</p>
              <StarPicker value={draftRating} onChange={setDraftRating} />

              <p className="text-xs font-semibold text-gray-500 mt-4 mb-1.5">Your review</p>
              <textarea
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-gray-200 p-3 text-sm text-gray-800 focus:outline-none focus:border-brand-buyer resize-none"
                placeholder="Share your experience…"
                aria-label="Your review"
              />

              {/* photos exist on product_reviews only */}
              {editing.type === "Product" && (
                <>
                  <p className="text-xs font-semibold text-gray-500 mt-4 mb-1.5">Photos</p>
                  <ReviewPhotoPicker photos={draftPhotos} onChange={setDraftPhotos} disabled={saving} />
                </>
              )}

              <div className="flex gap-3 mt-5">
                <button onClick={() => setEditing(null)}
                  className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-600 text-sm font-bold hover:bg-gray-200 transition-colors">
                  Cancel
                </button>
                <motion.button whileTap={TAP} transition={TAP_T} onClick={saveEdit} disabled={saving}
                  className="flex-1 py-3 rounded-xl text-white text-sm font-bold disabled:opacity-60" style={{ backgroundColor: CORAL }}>
                  {saving ? "Saving…" : "Save changes"}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete this review?"
        body="It will be removed from the page it's on. You can write a new one later."
        confirmLabel="Delete"
        onConfirm={() => { const r = confirmDelete; setConfirmDelete(null); if (r) void remove(r); }}
        onCancel={() => setConfirmDelete(null)}
      />

      <MobileBottomNav />
    </div>
  );
};

export default MyReviews;
