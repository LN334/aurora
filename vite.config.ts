import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    target: "chrome130",
    /* 主窗与桌面歌词窗各一个入口：歌词窗不需要主窗那套启动逻辑与样式。 */
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        lyric: resolve(__dirname, "lyric.html"),
      },
    },
  },
});
