import type { ReactNode } from "react";
import { useDisplayRole } from "@/contexts/DisplaySideContext";
import { LaptopTopBar } from "./BuyerTopBar";
import ToTopButton from "./ToTopButton";
import { BuyerFooter } from "./BuyerFooter";

/**
 * The frame of a page whose own heading bar ("← Edit profile", "← Privacy Policy") is all it draws: the page's <main>,
 * the To-top button, and, from a laptop's width up on the buyer side, the Cosora bar above it. A laptop has no bottom
 * bar, so without this a visitor on one of these pages had no way to search, their chats or the menu (buyer review
 * 2026-12-22). The page keeps its min-h-screen; under the bar it is that much shorter, so a short page doesn't scroll.
 */
export function OwnHeaderPage({ children }: { children: ReactNode }) {
  const buyer = useDisplayRole() === "buyer";
  return (
    <>
      {buyer && <LaptopTopBar />}
      <main className={buyer ? "lg:[&>.min-h-screen]:min-h-[calc(100vh_-_66px)]" : undefined}>{children}</main>
      {buyer && <BuyerFooter />}
      <ToTopButton />
    </>
  );
}
