import { defineConfig } from "vite-plus"

export default defineConfig({
  run: {
    tasks: {
      database: { command: "node src/main.ts database", cache: false },
    },
  },
})
