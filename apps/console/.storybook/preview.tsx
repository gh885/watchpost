/// <reference types="vite/client" />
import { definePreview } from "@storybook/react-vite"
import { useLayoutEffect } from "react"

import { TooltipProvider } from "../src/ui/components/ui/tooltip.tsx"
import "../src/ui/index.css"

type Scheme = "light" | "dark"

const preview = definePreview({
  addons: [],
  decorators: [
    (Story, context) => {
      const schemeValue: unknown = context.globals.scheme
      const scheme: Scheme = schemeValue === "dark" ? "dark" : "light"

      useLayoutEffect(() => {
        document.documentElement.dataset.colorScheme = scheme
      }, [scheme])

      return (
        <TooltipProvider delay={200}>
          <div className="min-h-36 bg-background p-6 text-foreground">
            <Story />
          </div>
        </TooltipProvider>
      )
    },
  ],
  globalTypes: {
    scheme: {
      description: "配色方案",
      toolbar: {
        title: "配色",
        icon: "contrast",
        items: [
          { value: "light", title: "浅色" },
          { value: "dark", title: "深色" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    scheme: "light",
  },
  parameters: {
    controls: { expanded: true },
    layout: "fullscreen",
  },
})

export default preview
