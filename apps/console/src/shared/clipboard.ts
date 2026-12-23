import { toast } from "@/components/ui/toast.tsx"

export async function copyWithToast(value: string, successTitle: string, failedTitle: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.add({ title: successTitle, type: "success" })
  } catch {
    toast.add({ title: failedTitle, type: "error" })
  }
}
