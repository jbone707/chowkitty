import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { StoreProvider } from "./lib/store";
import { CrashScreen } from "./components/CrashScreen";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashScreen>
      <StoreProvider>
        <App />
      </StoreProvider>
    </CrashScreen>
  </StrictMode>,
);
