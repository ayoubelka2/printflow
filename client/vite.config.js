import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// L'API (Express) tourne sur le port 3000 par defaut ; API_TARGET permet de changer la cible (tests).
const target = process.env.API_TARGET || "http://localhost:3000";
const proxy = { "/api": { target, changeOrigin: false } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  build: { outDir: "dist", emptyOutDir: true },
});
