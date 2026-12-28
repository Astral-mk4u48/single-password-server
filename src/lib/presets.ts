import type { AccountCategory } from "./types";

export interface StarterPresetTemplate {
  key: "email" | "git" | "cloud-storage";
  label: string;
  shortLabel: string;
  name: string;
  category: AccountCategory;
  url: string;
  username: string;
  ssoGroup: string;
  notes: string;
  defaultTotpSecret: string;
  defaultPassword: string;
}

export const STARTER_PRESETS: StarterPresetTemplate[] = [
  {
    key: "email",
    label: "Email (Stalwart Mail + Roundcube)",
    shortLabel: "Email",
    name: "Stalwart Mail + Roundcube",
    category: "email",
    url: "https://mail.homelab.internal",
    username: "pavan@homelab.internal",
    ssoGroup: "mail-users",
    notes: "IMAP/SMTP over TLS 993/465, OIDC webmail gateway backed by Authelia two_factor policy.",
    defaultTotpSecret: "JBSWY3DPEHPK3PXPKR4W23LM",
    defaultPassword: "Anchor-Mail-94!Relay#Crate",
  },
  {
    key: "git",
    label: "Git (Forgejo Self-Hosted)",
    shortLabel: "Git",
    name: "Forgejo Self-Hosted",
    category: "git",
    url: "https://git.homelab.internal",
    username: "pavan",
    ssoGroup: "git-maintainers",
    notes: "Primary self-hosted Git mirror, container registry, and Actions runner admin credential.",
    defaultTotpSecret: "KRSXG5CTMVRXEZLUORZGS3TP",
    defaultPassword: "Forge-Branch-72$Packet!Node",
  },
  {
    key: "cloud-storage",
    label: "Cloud Storage (Nextcloud)",
    shortLabel: "Cloud Storage",
    name: "Nextcloud Homelab",
    category: "cloud-storage",
    url: "https://cloud.homelab.internal",
    username: "pavan.cloud",
    ssoGroup: "cloud-storage",
    notes: "WebDAV sync, encrypted photo archive, and CalDAV/CardDAV endpoint behind reverse proxy SSO.",
    defaultTotpSecret: "MZXW6YTBOI4GC43FOJ2WY3DF",
    defaultPassword: "Harbor-Sync-58@Cluster&Vault",
  },
];

export const DEFAULT_LOCAL_MASTER_PASSWORD = "Ops-Homelab-Master-2026!";
export const DEFAULT_OWNER_EMAIL = "pavan@homelab.internal";
