import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The Claude iPhone app shows previews in an iOS WebKit view: build for older Safari too.
  build: { target: ["es2020", "safari15"] },
  test: {
    include: ["src/**/*.test.ts", "api/**/*.test.ts"],
  },
});
