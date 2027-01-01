import { TanStackDevtools } from "@tanstack/react-devtools"
import { formDevtoolsPlugin } from "@tanstack/react-form-devtools"
import { hotkeysDevtoolsPlugin } from "@tanstack/react-hotkeys-devtools"
import { pacerDevtoolsPlugin } from "@tanstack/react-pacer-devtools"
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools"
import { useRouter } from "@tanstack/react-router"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"
import { tableDevtoolsPlugin } from "@tanstack/react-table-devtools"

export function Devtools() {
  const router = useRouter()
  return (
    <TanStackDevtools
      plugins={[
        // x18n-ignore
        { name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
        // x18n-ignore
        { name: "TanStack Router", render: <TanStackRouterDevtoolsPanel router={router} /> },
        tableDevtoolsPlugin(),
        formDevtoolsPlugin(),
        hotkeysDevtoolsPlugin(),
        pacerDevtoolsPlugin(),
      ]}
    />
  )
}
