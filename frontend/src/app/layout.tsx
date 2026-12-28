import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./studio.css";
import "./editor.css";
import "./account.css";

export const metadata = {
  title: "Filmrail — Video editor",
  description: "A conversational video editing workspace.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>{children}</body>
    </html>
  );
}
