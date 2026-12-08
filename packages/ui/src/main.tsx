/// <reference types="vite/client" />
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import { TooltipProvider } from "@/components/ui/tooltip.tsx"

const rootElement = document.getElementById("root")
if (rootElement === null) throw new Error("缺少 #root 元素")

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <TooltipProvider delay={200}>
        <App />
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
)
