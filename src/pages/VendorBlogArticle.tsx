import { useEffect } from "react";
import { Navigate, useParams } from "react-router-dom";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import LoadFailed from "@/components/LoadFailed";
import { useJournalPosts } from "@/lib/queries/journal";

/**
 * /seller/blogs/:blogId opens the post in the Journal (/blogs/<slug>), where every article is read. It used to render
 * one of five articles hardcoded in the app (2026-12-12); an address that names no published post goes back to the list.
 */
const VendorBlogArticle = () => {
  const { blogId } = useParams();
  const posts = useJournalPosts();
  const post = posts.data?.find((p) => p.slug === blogId || p.id === blogId);

  useEffect(() => {
    if (post) window.location.replace(post.href);
  }, [post]);

  if (posts.isError) {
    return (
      <DashboardLayout>
        <LoadFailed label="We couldn't load the article." onRetry={() => void posts.refetch()} />
      </DashboardLayout>
    );
  }
  if (posts.isSuccess && !post) return <Navigate to="/seller/blogs" replace />;
  return (
    <DashboardLayout>
      <div className="flex min-h-[40vh] items-center justify-center" aria-busy="true">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-vendor border-t-transparent" aria-label="Opening the article" />
      </div>
    </DashboardLayout>
  );
};

export default VendorBlogArticle;
