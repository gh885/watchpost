import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconSeer } from "@sentry/icons/seer"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button.tsx"
import { toast } from "@/components/ui/toast.tsx"

export function IssueAssistantActions() {
  const { t } = useTranslation("issues")

  return (
    <>
      <Button
        variant="secondary"
        aria-label={t("feed.askSeer")}
        onClick={() => {
          toast.add({ title: t("feed.seerUnavailable") })
        }}
      >
        <IconSeer aria-hidden="true" className="size-3.5" />
        <span>{t("feed.askSeer")}</span>
      </Button>
      <Button
        variant="secondary"
        aria-label={t("feed.feedback")}
        onClick={() => {
          toast.add({ title: t("feed.feedbackUnavailable") })
        }}
      >
        <IconMegaphone aria-hidden="true" className="size-3.5" />
        <span>{t("feed.feedback")}</span>
      </Button>
    </>
  )
}
