import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { Button } from '@/components/ui/button'
import {
  showsWslDriveGitRemovalNotice,
  withWslBridgeRemovalDismissal,
  wslDriveGitRemovalNoticeKey
} from '../wsl-move/wsl-bridge-removal-notice-eligibility'

const EMPTY: readonly string[] = []

/** Heads-up under the Git row's "Use Git for Windows": WSL Git on a Windows drive goes away later. */
export function WslDriveGitRemovalNotice({
  projectId
}: {
  projectId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const dismissed = useAppStore((s) => s.settings?.wslBridgeRemovalNoticesDismissed ?? EMPTY)
  // Mounted only while the project is still on WSL Git; the converted row has no notice.
  if (!showsWslDriveGitRemovalNotice(projectId, dismissed)) {
    return null
  }
  const dismiss = (): void => {
    const { settings, updateSettings } = useAppStore.getState()
    const key = wslDriveGitRemovalNoticeKey(projectId)
    void updateSettings({
      wslBridgeRemovalNoticesDismissed: withWslBridgeRemovalDismissal(
        settings?.wslBridgeRemovalNoticesDismissed,
        key
      )
    })
  }
  return (
    <div
      data-testid="wsl-drive-git-removal-notice"
      className="flex items-start justify-between gap-2 text-xs text-muted-foreground"
    >
      <p className="leading-snug">
        {t(
          'wslDriveProject.removalNotice',
          'A future update stops running Git in WSL for projects on a Windows drive. Use Git for Windows to keep this project working the same way.'
        )}
      </p>
      <Button type="button" variant="ghost" size="xs" onClick={dismiss}>
        {t('wslDriveProject.removalNoticeDismiss', 'Dismiss')}
      </Button>
    </div>
  )
}
