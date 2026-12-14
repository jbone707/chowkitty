import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The Claude iPhone app shows previews in an iOS WebKit view: build for older Safari too.
  build: {
    target: ["es2020", "safari15"],
    // The admin dashboard is its own page (admin.html), so the app never loads its code.
    rollupOptions: { input: { main: "index.html", admin: "admin.html" } },
  },
  // Which deploy a reported error came from (admin dashboard, Recent errors).
  define: { __BUILD__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7)) },
  test: {
    include: ["src/**/*.test.ts", "api/**/*.test.ts"],
  },
});
