import type { Metadata } from "next";
import { ThemeProvider } from "./theme";
import { RuntimeProvider } from "./runtime";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ScamShield AI", template: "%s | ScamShield AI" },
  description: "Local, privacy-first checks for suspicious digital content.",
  referrer: "no-referrer",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <ThemeProvider>
          <RuntimeProvider>{children}</RuntimeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
