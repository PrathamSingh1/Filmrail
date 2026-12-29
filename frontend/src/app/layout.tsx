import { Toaster } from "sonner";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./studio.css";
import "./editor.css";
import "./account.css";
import "./workspace.css";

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
      <body>
        {children}
        <Toaster
          theme="dark"
          position="top-right"
          closeButton
          visibleToasts={3}
          offset={{ top: 60, right: 18 }}
          mobileOffset={{ top: 58, left: 16, right: 16 }}
          toastOptions={{
            style: {
              background: "#242426",
              border: "1px solid #414145",
              color: "#f3f3f4",
              borderRadius: 12,
              overflowWrap: "anywhere",
            },
          }}
        />
      </body>
    </html>
  );
}
