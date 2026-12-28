import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "OnePasswordServer - Self-hosted credential vault and SSO config workspace";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: "#F7F8FA",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          fontFamily: "sans-serif",
          color: "#111827",
          border: "1px solid #DDE2EA",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "10px",
              backgroundColor: "#0F4C81",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFFFFF",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            OP
          </div>
          <div style={{ fontSize: "26px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            OnePasswordServer
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "920px" }}>
          <div
            style={{
              fontSize: "56px",
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: "#111827",
            }}
          >
            Single-password vault and SSO config workspace for self-hosted apps
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#525D70",
            }}
          >
            AES-256-GCM envelope encryption, RFC 6238 TOTP MFA, password reuse detection, and Authelia or Caddy export.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #DDE2EA",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#525D70",
          }}
        >
          <div style={{ display: "flex", gap: "24px" }}>
            <span>AES-256-GCM</span>
            <span>Scrypt Verification</span>
            <span>TOTP 2FA</span>
            <span>Authelia YAML</span>
          </div>
          <div style={{ color: "#0F4C81", fontWeight: 600 }}>single-password-server</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
