import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["DM Sans", "system-ui", "sans-serif"],
        display: ["Playfair Display", "Georgia", "serif"],
      },
      colors: {
        // The site theme's brand colours (admin completion Phase 9). The channels live in
        // index.css (--brand-*), so opacity modifiers work: bg-brand-buyer/10.
        brand: {
          vendor: "rgb(var(--brand-vendor) / <alpha-value>)",
          buyer: "rgb(var(--brand-buyer) / <alpha-value>)",
          // The buyer colour, deepened: the sign-up screens' background and buttons (buyer sign-up audit, Low item 3;
          // they were a fixed maroon hex). Derived from the theme, so they follow the colour set in Cosora-Admin, and
          // white text on them keeps about 7:1 contrast. No opacity modifier: use bg-brand-buyer/10 for tints.
          "buyer-deep": "color-mix(in srgb, rgb(var(--brand-buyer)) 68%, black)",
          "buyer-deeper": "color-mix(in srgb, rgb(var(--brand-buyer)) 58%, black)",
          // The seller colour deepened, for hovers and pressed states (it replaced the fixed #1d5ed6 / #1f5fe0).
          "vendor-deep": "color-mix(in srgb, rgb(var(--brand-vendor)) 88%, black)",
          // The colour of the side the page belongs to: buyer pages the buyer colour, seller pages (DashboardLayout,
          // body.vendor-theme) the seller colour. For surfaces both sides share: chat, support, reviews.
          side: "rgb(var(--brand-side) / <alpha-value>)",
          "side-deep": "color-mix(in srgb, rgb(var(--brand-side)) 88%, black)",
          success: "rgb(var(--brand-success) / <alpha-value>)",
          border: "rgb(var(--brand-border) / <alpha-value>)",
          ink: "rgb(var(--brand-ink) / <alpha-value>)",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        // primary, accent and ring are the side's own brand colour (Mitra, 2026-12-06: "the theme of different sides
        // should be continued in that entire side"): the buyer colour, and the seller colour under DashboardLayout.
        ring: "rgb(var(--brand-side) / <alpha-value>)",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "rgb(var(--brand-side) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "rgb(var(--brand-side) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        gold: {
          DEFAULT: "hsl(var(--gold))",
          light: "hsl(var(--gold-light))",
          dark: "hsl(var(--gold-dark))",
        },
        charcoal: {
          DEFAULT: "hsl(var(--charcoal))",
          light: "hsl(var(--charcoal-light))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.4s ease-out",
        "slide-in": "slide-in 0.3s ease-out",
        shimmer: "shimmer 2s infinite linear",
      },
      boxShadow: {
        elegant: "var(--shadow-lg)",
        gold: "var(--shadow-gold)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
