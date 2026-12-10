import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = process.env.DRAFT_API ?? "http://127.0.0.1:3788";

export default defineConfig({
  root: "client",
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  server: {
    port: 5173,
    host: "0.0.0.0",
    fs: { allow: [".."] },
    proxy: {
      "/socket.io": { target: api, ws: true },
      "/api": { target: api },
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
