import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/lib/toast";

/**
 * Only a signed-in buyer writes a review (Mitra, 2026-12-03). Signed out, Write a Review asks the visitor to sign in
 * instead of opening a form whose words would be lost at Submit. Signing in brings them back (lib/returnTo.ts).
 */
export function useReviewSignIn() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  return (openForm: () => void) => {
    // Until the session is read, nobody is known to be signed out.
    if (loading) return;
    if (user) return openForm();
    toast.info("Sign in to write a review", {
      description: "Reviews are posted from your Cosora account.",
      action: { label: "Sign in", onClick: () => navigate("/login") },
    });
  };
}
