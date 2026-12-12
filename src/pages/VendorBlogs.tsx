import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Search, ArrowRight, BookOpen, Newspaper } from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import LoadFailed from "@/components/LoadFailed";
import { useJournalPosts } from "@/lib/queries/journal";

const ALL = "All Categories";
const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};
const listContainer = {
  show: { transition: { staggerChildren: 0.055 } },
};
const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};

const VendorBlogs = () => {
  const reduced = useReducedMotion();
  const [activeCategory, setActiveCategory] = useState<string>(ALL);
  const [searchQuery, setSearchQuery] = useState("");
  const posts = useJournalPosts();
  const blogs = useMemo(() => posts.data ?? [], [posts.data]);
  const categories = useMemo(
    () => [ALL, ...Array.from(new Set(blogs.map((b) => b.category).filter((c): c is string => Boolean(c)))).sort()],
    [blogs],
  );

  const filteredBlogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blogs.filter((blog) => {
      const matchesCategory = activeCategory === ALL || blog.category === activeCategory;
      const haystack = `${blog.title} ${blog.excerpt ?? ""} ${blog.tags.join(" ")}`.toLowerCase();
      return matchesCategory && haystack.includes(q);
    });
  }, [activeCategory, blogs, searchQuery]);

  return (
    <DashboardLayout>
      <motion.div variants={reduced ? {} : page} initial="hidden" animate="show" className="space-y-6 pb-8">
        <motion.div variants={section} className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5 text-accent" />
            Vendor stories, product marketing, and growth tips
          </div>
          <h1 className="text-2xl font-semibold text-foreground lg:text-3xl">Blogs</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Read Cosora company updates and practical community advice for vendors looking to grow their textile and fashion business.
          </p>
        </motion.div>

        <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search articles"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.length > 1 && categories.map((category) => (
              <motion.div key={category} whileTap={TAP} transition={TAP_T}>
                <Button
                  type="button"
                  variant={activeCategory === category ? "default" : "outline"}
                  size="sm"
                  className={activeCategory === category ? "bg-accent text-accent-foreground hover:bg-accent/90" : ""}
                  onClick={() => setActiveCategory(category)}
                >
                  {category}
                </Button>
              </motion.div>
            ))}
          </div>
        </div>

        {posts.isError ? (
          <LoadFailed label="We couldn't load the articles." onRetry={() => void posts.refetch()} />
        ) : posts.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Card key={i} className="overflow-hidden border-border/70">
                <div className="aspect-[16/10] animate-pulse bg-muted" />
                <CardContent className="space-y-2 p-4">
                  <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-full animate-pulse rounded bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
        <motion.div variants={listContainer} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredBlogs.map((blog) => (
            <motion.article
              key={blog.id}
              variants={listItem}
            >
              {/* The post opens in the Journal (its own app at /blogs), so a plain link: a router Link would stay in this app. */}
              <a href={blog.href} className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="group h-full overflow-hidden border-border/70 transition-shadow hover:shadow-lg">
                <div className="aspect-[16/10] overflow-hidden bg-muted">
                  {blog.image ? (
                    <img src={blog.image} alt={blog.imageAlt ?? ""} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground"><Newspaper className="h-8 w-8" aria-hidden /></div>
                  )}
                </div>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {blog.category && (
                      <Badge variant="secondary" className="text-[10px] uppercase tracking-wide">
                        {blog.category}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground">{DATE.format(new Date(blog.publishedAt))}</span>
                    {blog.readTime && <span className="text-xs text-muted-foreground" data-no-translate>{blog.readTime}</span>}
                  </div>
                  {/* The Journal is written in English; its words aren't machine-translated here. */}
                  <div className="space-y-1" data-no-translate>
                    <h2 className="line-clamp-2 text-base font-semibold text-foreground">{blog.title}</h2>
                    {blog.excerpt && <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{blog.excerpt}</p>}
                  </div>
                  {blog.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5" data-no-translate>
                      {blog.tags.map((tag) => (
                        <span key={tag} className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    {blog.author ? <span className="text-xs text-muted-foreground">By <span data-no-translate>{blog.author}</span></span> : <span />}
                    <span className="inline-flex h-8 items-center gap-1 px-2 text-sm font-medium text-accent">
                      Read more
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </CardContent>
              </Card>
              </a>
            </motion.article>
          ))}
        </motion.div>
        )}

        {posts.isSuccess && filteredBlogs.length === 0 && (
          <motion.div variants={section}>
            <Card className="border-border/70">
              <CardContent className="py-12 text-center">
                <p className="text-sm text-muted-foreground">{blogs.length === 0 ? "No articles yet." : "No blog articles matched your search."}</p>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </motion.div>
    </DashboardLayout>
  );
};

export default VendorBlogs;
