// ─────────────────────────────────────────────────────────────
// The verification-code email (Mitra, 2026-12-21: "create a proper template for the OTP … check how other SaaS
// companies send their email OTP"). Used by email-verify.
//
// The shape follows what transactional senders converge on (Slack, Notion, Vercel-style code emails; Sequenzy's and
// Loops' write-ups of verification emails):
//   * subject names the product and the purpose, never the code (lock screens and previews show subjects)
//   * a hidden preview line (preheader) that says what the email is for, without the code
//   * brand mark, one heading that names the action, one line saying where to type the code and for which address
//   * the code alone, large, in a box, as real text (selectable; no image needed; Gmail offers "Copy")
//   * how long it lasts and that it works once
//   * a calm "didn't ask for this?" line and a "never share this code" line
//   * a small footer: why they got it, where to get help, who sends it
//   * a plain-text part with the same content; no tracking pixel, no marketing, no unsubscribe (it's not marketing)
//
// Cosora's own words only, plus the code and the address it went to (claude.md: nothing one user wrote leaves the app
// in a message to another). English, Hindi or Gujarati; the legal line stays English everywhere (src/lib/company.ts).
// No Deno APIs, so Node renders it too (scripts/email-verify/otp-email-check.mjs).
// ─────────────────────────────────────────────────────────────

export type OtpLang = "en" | "hi" | "gu";

export interface OtpEmailInput {
  code: string;
  /** The address the code goes to (normalised). */
  email: string;
  lang: OtpLang;
  minutes: number;
  /** Where the Help and Privacy links point; default https://www.cosora.in. */
  siteUrl?: string;
  /** The wordmark image's address; default the hosted PNG. A test send passes "cid:..." for an inline attachment. */
  wordmarkSrc?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

// The same company line as src/lib/company.ts (COMPANY.legalName); change both together.
const LEGAL_LINE = "Cosora is a brand of Fearce Textiles Private Limited · Gurugram, Haryana, India";
const SUPPORT_EMAIL = "teamcosora@gmail.com";
// The Cosora wordmark, in the logo's own lettering, white, as a PNG (Gmail and Outlook don't draw SVG or web fonts):
// public/email/. It sits on a Cosora-red band at the top of the card, so it is visible in light and dark mode.
const WORDMARK_URL = "https://www.cosora.in/email/cosora-wordmark-white.png";
const BRAND_RED = "#B70100";

interface Copy {
  subject: string;
  preheader: (m: number) => string;
  heading: string;
  /** Text before and after the address. */
  intro: [string, string];
  /** The words right before the code: "Your Cosora verification code is". */
  codeLabel: string;
  expiry: (m: number) => string;
  notYou: string;
  neverShare: string;
  questions: string;
  help: string;
  privacy: string;
  why: string;
}

const COPY: Record<OtpLang, Copy> = {
  en: {
    subject: "Your Cosora verification code",
    preheader: (m) => `Use this code to verify your email address on Cosora. It expires in ${m} minutes.`,
    heading: "Verify your email address",
    intro: ["Enter this code on Cosora to verify ", "."],
    codeLabel: "Your Cosora verification code is",
    expiry: (m) => `This code expires in ${m} minutes and can be used only once.`,
    notYou: "Didn't ask for this? Someone may have typed your email address by mistake. You can safely ignore this email; nothing will change on any account.",
    neverShare: "Never share this code with anyone. Cosora will never ask for it on a call, on WhatsApp or in a chat.",
    questions: "Questions? Write to us at",
    help: "Help",
    privacy: "Privacy Policy",
    why: "You're getting this email because this address was entered on Cosora.",
  },
  hi: {
    subject: "आपका कोसोरा सत्यापन कोड",
    preheader: (m) => `कोसोरा पर अपना ईमेल पता सत्यापित करने के लिए यह कोड डालें। यह ${m} मिनट में समाप्त हो जाएगा।`,
    heading: "अपना ईमेल पता सत्यापित करें",
    intro: ["कोसोरा पर ", " सत्यापित करने के लिए यह कोड डालें।"],
    codeLabel: "आपका कोसोरा सत्यापन कोड है",
    expiry: (m) => `यह कोड ${m} मिनट में समाप्त हो जाएगा और केवल एक बार इस्तेमाल हो सकता है।`,
    notYou: "यह आपने नहीं मांगा? हो सकता है किसी ने गलती से आपका ईमेल पता डाल दिया हो। आप इस ईमेल को अनदेखा कर सकते हैं; किसी भी खाते में कुछ नहीं बदलेगा।",
    neverShare: "यह कोड कभी किसी के साथ साझा न करें। कोसोरा इसे कभी भी कॉल, व्हाट्सऐप या चैट पर नहीं मांगेगा।",
    questions: "कोई सवाल? हमें यहाँ लिखें:",
    help: "सहायता",
    privacy: "गोपनीयता नीति",
    why: "आपको यह ईमेल इसलिए मिला क्योंकि कोसोरा पर यह पता डाला गया था।",
  },
  gu: {
    subject: "તમારો કોસોરા ચકાસણી કોડ",
    preheader: (m) => `કોસોરા પર તમારું ઈમેલ સરનામું ચકાસવા માટે આ કોડ દાખલ કરો. તે ${m} મિનિટમાં સમાપ્ત થશે.`,
    heading: "તમારું ઈમેલ સરનામું ચકાસો",
    intro: ["કોસોરા પર ", " ચકાસવા માટે આ કોડ દાખલ કરો."],
    codeLabel: "તમારો કોસોરા ચકાસણી કોડ છે",
    expiry: (m) => `આ કોડ ${m} મિનિટમાં સમાપ્ત થશે અને ફક્ત એક જ વાર વાપરી શકાય છે.`,
    notYou: "આ તમે નથી માગ્યું? કદાચ કોઈએ ભૂલથી તમારું ઈમેલ સરનામું લખ્યું હોય. તમે આ ઈમેલને અવગણી શકો છો; કોઈ પણ ખાતામાં કંઈ બદલાશે નહીં.",
    neverShare: "આ કોડ ક્યારેય કોઈની સાથે શેર ન કરો. કોસોરા તેને ક્યારેય કૉલ, વૉટ્સએપ કે ચેટ પર નહીં માગે.",
    questions: "કોઈ પ્રશ્ન? અમને અહીં લખો:",
    help: "મદદ",
    privacy: "ગોપનીયતા નીતિ",
    why: "તમને આ ઈમેલ એટલા માટે મળ્યો છે કારણ કે કોસોરા પર આ સરનામું દાખલ કરવામાં આવ્યું હતું.",
  },
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const FONT = "Arial, 'Helvetica Neue', Helvetica, 'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif";
const MONO = "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', 'Courier New', monospace";

export function renderVerifyEmail(input: OtpEmailInput): RenderedEmail {
  const c = COPY[input.lang] ?? COPY.en;
  const site = (input.siteUrl || "https://www.cosora.in").replace(/\/$/, "");
  const code = input.code.replace(/\D/g, "");
  const email = input.email;
  const e = escapeHtml;
  const helpUrl = `${site}/help`;
  const privacyUrl = `${site}/privacy`;

  // The preview line is padded so the client doesn't pull body text into the inbox preview after it.
  const padding = "&#847;&zwnj;&nbsp;".repeat(60);

  const html = `<!DOCTYPE html>
<html lang="${input.lang}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${e(c.subject)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .cz-bg { background: #111113 !important; }
    .cz-card { background: #1c1c1f !important; border-color: #2e2e33 !important; }
    .cz-ink { color: #f4f4f5 !important; }
    .cz-muted { color: #b4b4bb !important; }
    .cz-code { background: #26262a !important; border-color: #3a3a40 !important; color: #ffffff !important; }
    .cz-rule { border-top-color: #2e2e33 !important; }
    .cz-link { color: #d4d4d8 !important; }
  }
  @media only screen and (max-width: 600px) {
    .cz-pad { padding: 28px 22px !important; }
    .cz-pad-band { padding: 20px 22px !important; }
    .cz-code { font-size: 30px !important; letter-spacing: 7px !important; }
  }
</style>
</head>
<body class="cz-bg" style="margin:0;padding:0;background:#f4f4f5;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${e(c.preheader(input.minutes))}${padding}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="cz-bg" style="background:#f4f4f5;">
  <tr>
    <td align="center" style="padding:32px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
          <td class="cz-pad-band" bgcolor="${BRAND_RED}" style="background:${BRAND_RED};border-radius:14px 14px 0 0;padding:22px 40px;">
            <img src="${e(input.wordmarkSrc || WORDMARK_URL)}" width="132" height="27" alt="Cosora" style="display:block;border:0;width:132px;height:27px;font:700 22px/1 ${FONT};color:#ffffff;">
          </td>
        </tr>
        <tr>
          <td class="cz-card cz-pad" style="background:#ffffff;border:1px solid #e4e4e7;border-top:0;border-radius:0 0 14px 14px;padding:34px 40px 36px;">
            <h1 class="cz-ink" style="margin:0 0 12px;font:700 22px/1.35 ${FONT};color:#18181b;">${e(c.heading)}</h1>
            <p class="cz-muted" style="margin:0 0 24px;font:400 15px/1.6 ${FONT};color:#3f3f46;">${e(c.intro[0])}<strong class="cz-ink" style="color:#18181b;">${e(email)}</strong>${e(c.intro[1])}</p>
            <p class="cz-muted" style="margin:0 0 8px;font:400 14px/1.5 ${FONT};color:#52525b;text-align:center;">${e(c.codeLabel)}</p>
            <div class="cz-code" style="background:#f4f4f5;border:1px solid #e4e4e7;border-radius:12px;padding:18px 12px;text-align:center;font:700 34px/1.2 ${MONO};letter-spacing:10px;color:#18181b;">${code}</div>
            <p class="cz-muted" style="margin:14px 0 0;font:400 14px/1.6 ${FONT};color:#52525b;text-align:center;">${e(c.expiry(input.minutes))}</p>
            <div class="cz-rule" style="border-top:1px solid #e4e4e7;margin:28px 0 20px;line-height:0;font-size:0;">&nbsp;</div>
            <p class="cz-muted" style="margin:0 0 12px;font:400 14px/1.6 ${FONT};color:#52525b;">${e(c.notYou)}</p>
            <p class="cz-ink" style="margin:0;font:700 14px/1.6 ${FONT};color:#27272a;">${e(c.neverShare)}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:22px 12px 0;text-align:center;font:400 12px/1.7 ${FONT};color:#71717a;" class="cz-muted">
            ${e(c.questions)} <a href="mailto:${SUPPORT_EMAIL}" class="cz-link" style="color:#52525b;text-decoration:underline;">${SUPPORT_EMAIL}</a><br>
            <a href="${e(helpUrl)}" class="cz-link" style="color:#52525b;text-decoration:underline;">${e(c.help)}</a>
            &nbsp;·&nbsp;
            <a href="${e(privacyUrl)}" class="cz-link" style="color:#52525b;text-decoration:underline;">${e(c.privacy)}</a><br>
            ${e(c.why)}<br>
            ${e(LEGAL_LINE)}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  const text = [
    c.heading,
    "",
    `${c.intro[0]}${email}${c.intro[1]}`,
    "",
    `${c.codeLabel}: ${code}`,
    "",
    c.expiry(input.minutes),
    "",
    c.notYou,
    "",
    c.neverShare,
    "",
    "—",
    `${c.questions} ${SUPPORT_EMAIL}`,
    `${c.help}: ${helpUrl}`,
    `${c.privacy}: ${privacyUrl}`,
    c.why,
    LEGAL_LINE,
  ].join("\n");

  return { subject: c.subject, html, text };
}
