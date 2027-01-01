import { resolve } from "node:path"

import tailwindcss from "@tailwindcss/vite"
import { devtools } from "@tanstack/devtools-vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite-plus"

export default defineConfig({
  devtools: {
    apply: "serve",
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react({ compiler: true }),
  ],
  experimental: {
    bundledDev: true,
  },
  dev: {
    sourcemap: {
      css: true,
    },
  },
  resolve: {
    alias: {
      "#": resolve(import.meta.dirname, "./src"),
      "@": resolve(import.meta.dirname, "./src/ui"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 40,
            },
            {
              name: "vendor-tanstack",
              test: /[\\/]node_modules[\\/]@tanstack[\\/](?!charts[\\/])/,
              priority: 30,
            },
            {
              name: "vendor-base-ui",
              test: /[\\/]node_modules[\\/](@base-ui|@floating-ui)[\\/]/,
              priority: 25,
            },
            {
              name: "vendor-i18n",
              test: /[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
})
