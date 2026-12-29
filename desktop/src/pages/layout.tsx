import { createRoot } from "react-dom/client";
import Page from "./page";
import { Toaster } from "sonner";
import "./studio.css";
import "./editor.css";
import "./account.css";
import "./workspace.css";

createRoot(document.getElementById("root")!).render(
  <>
    {" "}
    <Page />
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
  </>,
);
