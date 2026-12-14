import { useId } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { useProfileScoreState } from "@/lib/queries/vendorDashboard";

interface BusinessProfileScoreProps {
  /** Optional override; defaults to the shared live profile score. */
  score?: number;
}

export const BusinessProfileScore = ({ score: scoreOverride }: BusinessProfileScoreProps) => {
  const navigate = useNavigate();
  const ringId = `score-ring-${useId().replace(/:/g, "")}`;
  const state = useProfileScoreState();
  const score = scoreOverride ?? state.score;
  // No number until the vendor's own rows have answered: a ring that flashed 0% on every load (SH-008) was
  // a number nobody had computed.
  const loading = scoreOverride == null && state.isLoading;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - ((score ?? 0) / 100) * circumference;

  // `lg:h-full` below only bites where a parent hands this card a definite
  // height — the SellerHome grid row it shares with the promo banner. On
  // /dashboard the parent is auto-height, so it resolves to auto: no change.
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="seller-card p-4 sm:p-5 lg:h-full"
    >
      <div className="flex items-center gap-4 lg:h-full">
        <div
          className="relative flex-shrink-0 w-24 h-24"
          data-testid="profile-score-ring"
          data-loading={loading ? "true" : "false"}
        >
          <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
            {/* The seller colour deepening around the ring (2026-12-14). */}
            <defs>
              <linearGradient id={ringId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" style={{ stopColor: "rgb(var(--brand-vendor))" }} />
                <stop offset="100%" style={{ stopColor: "color-mix(in srgb, rgb(var(--brand-vendor)) 70%, black)" }} />
              </linearGradient>
            </defs>
            <circle cx="48" cy="48" r={radius} fill="none" strokeWidth="6" className="stroke-brand-vendor/10" />
            {!loading && score != null && <motion.circle
              cx="48" cy="48" r={radius} fill="none" strokeWidth="6" strokeLinecap="round"
              stroke={`url(#${ringId})`}
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset }}
              transition={{ duration: 1, delay: 0.3 }}
            />}
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            {loading ? (
              <span className="h-6 w-10 seller-shimmer rounded" aria-label="Loading score" />
            ) : score != null ? (
              <span className="text-2xl font-bold text-foreground">{score}%</span>
            ) : (
              <span className="text-2xl font-bold text-muted-foreground">–</span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-foreground mb-0.5">Increase Business Profile Score</h3>
          <p className="text-xs text-muted-foreground mb-3">Reach out to more customers</p>
          <Button
            onClick={() => navigate("/business-profile-score")}
            className="bg-gradient-to-br from-brand-vendor to-brand-vendor-deep text-white text-xs px-4 py-1.5 rounded-full h-auto shadow-[0_6px_14px_-8px_rgb(var(--brand-vendor)/0.9)] hover:opacity-95"
          >
            Increase score
          </Button>
        </div>
      </div>
    </motion.div>
  );
};