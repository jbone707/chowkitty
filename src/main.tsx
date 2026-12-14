import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AccountRoot } from "./lib/account";
import { CrashScreen } from "./components/CrashScreen";
import { cloud } from "./lib/cloud";
import { startUsage } from "./lib/usage";
import "./styles.css";

startUsage(cloud);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashScreen>
      <AccountRoot>
        <App />
      </AccountRoot>
    </CrashScreen>
  </StrictMode>,
);
