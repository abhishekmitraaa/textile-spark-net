import { useEffect } from "react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, toast as sonner } from "sonner";
import { connectToasts } from "@/lib/toast";
import { useMinWidth } from "@/hooks/useMinWidth";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** The toaster itself; loaded by ./sonner.tsx. */
export default function SonnerToaster(props: ToasterProps) {
  const { theme = "system" } = useTheme();
  // At the top on a phone (buyer review 2026-12-22): at the bottom a message covered the bottom bar, the chat box and a
  // sheet's buttons, and with the keyboard open it was behind the keyboard.
  const laptop = useMinWidth(1024);

  // After <Sonner> has subscribed (a child's effects run first), so nothing shown here is missed.
  useEffect(() => connectToasts(({ kind, title, options }) => { sonner[kind](title, options); }), []);

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position={laptop ? "bottom-right" : "top-center"}
      mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)", left: 12, right: 12 }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}
