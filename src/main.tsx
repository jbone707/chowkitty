import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AccountRoot } from "./lib/account";
import { CrashScreen } from "./components/CrashScreen";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashScreen>
      <AccountRoot>
        <App />
      </AccountRoot>
    </CrashScreen>
  </StrictMode>,
);
