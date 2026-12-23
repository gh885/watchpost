import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { getRouter } from "#/router.tsx"
import "@/lib/css-properties.ts"

import "#/styles.css"

const router = getRouter()
document.documentElement.lang = router.options.context.i18n.language

const root = document.getElementById("root")
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
}
