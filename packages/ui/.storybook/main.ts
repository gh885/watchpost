import type { StorybookConfig } from "@storybook/react-vite"

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.tsx"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  core: {
    disableTelemetry: true,
  },
  async viteFinal(viteConfig) {
    const { mergeConfig } = await import("vite")

    return mergeConfig(viteConfig, {
      resolve: {
        alias: {
          "npm:@voidzero-dev/vite-plus-core": "@voidzero-dev/vite-plus-core",
        },
      },
      optimizeDeps: {
        include: ["@base-ui/react", "lucide-react", "sonner"],
      },
    })
  },
}

export default config
