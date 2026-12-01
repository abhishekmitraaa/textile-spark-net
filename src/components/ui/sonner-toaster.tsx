import { useEffect } from "react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, toast as sonner } from "sonner";
import { connectToasts } from "@/lib/toast";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** The toaster itself; loaded by ./sonner.tsx. */
export default function SonnerToaster(props: ToasterProps) {
  const { theme = "system" } = useTheme();

  // After <Sonner> has subscribed (a child's effects run first), so nothing shown here is missed.
  useEffect(() => connectToasts(({ kind, title, options }) => { sonner[kind](title, options); }), []);

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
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
