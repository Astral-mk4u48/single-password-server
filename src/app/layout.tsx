import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "@/styles/theme.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || "https://single-password-server.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "OnePasswordServer | Self-Hosted Credential Vault & SSO Workspace",
    template: "%s | OnePasswordServer",
  },
  description:
    "Manage self-hosted application credentials behind a single master password with AES-256-GCM envelope encryption, RFC 6238 TOTP MFA, login verification, and Authelia or Caddy SSO export.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "OnePasswordServer",
    title: "OnePasswordServer | Self-Hosted Credential Vault & SSO Workspace",
    description:
      "Browser-based credential vault for self-hosted apps with AES-256-GCM encryption, recovery key support, TOTP 2FA, and reverse-proxy SSO export.",
  },
  twitter: {
    card: "summary_large_image",
    title: "OnePasswordServer | Self-Hosted Credential Vault",
    description:
      "Manage self-hosted app credentials with AES-256-GCM encryption, live TOTP 2FA, login verification, and Authelia/Caddy SSO export.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7F8FA",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-[100svh] bg-canvas text-ink antialiased selection:bg-accent-soft selection:text-accent">
        {children}
      </body>
    </html>
  );
}
