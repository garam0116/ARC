import { defineConfig } from "vite";

// 상대 경로로 빌드해 GitHub Pages 같은 하위 경로에서도 열리도록 합니다.
export default defineConfig({
  base: "./",
});
