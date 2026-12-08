import React, { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { wslSetVersion2Command } from '../../../../shared/remote-runtime/wsl-hosts/wsl-host-failure-copy'
import { isWslHostsSettingOn } from '../../../../shared/remote-runtime/wsl-hosts/wsl-hosts-setting'
import { useWslHostsAcceptNewWork } from '../../runtime/hosts/wsl/use-wsl-hosts-enabled'
import { wsl1DistroReason } from '../sidebar/host-admission/wsl/wsl-host-distro-model'
import { wslBridgeDistros } from './wsl-bridge-move-prompt-eligibility'
import { moveWslBridgeDistro } from './wsl-bridge-move-distro'
import {
  withWslBridgeRemovalDismissal,
  wslBridgeRemovalNotices,
  type WslBridgeRemovalNotice
} from './wsl-bridge-removal-notice-eligibility'
import {
  useWslMoveOrchestratorStatus,
  wslMoveOrchestratorDistroKey
} from './wsl-move-orchestrator-status'

const EMPTY: readonly string[] = []

/** Reads distro versions once when there are bridge projects: registry plus `--running`, never a boot. */
function useWsl1Distros(enabled: boolean): ReadonlySet<string> {
  const [wsl1, setWsl1] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    const api = window.api.runtimeEnvironments?.wslHosts
    if (!enabled || !api) {
      return
    }
    let live = true
    void api
      .listDistros()
      .then((distros) => {
        if (live) {
          const keys = distros
            .filter((distro) => distro.version === 1)
            .map((distro) => wslMoveOrchestratorDistroKey(distro.name))
          setWsl1(new Set(keys))
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [enabled])
  return wsl1
}

function dismiss(key: string): void {
  const { settings, updateSettings } = useAppStore.getState()
  const next = withWslBridgeRemovalDismissal(settings?.wslBridgeRemovalNoticesDismissed, key)
  void updateSettings({ wslBridgeRemovalNoticesDismissed: next })
}

function NoticeCard({ notice }: { notice: WslBridgeRemovalNotice }): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const { distro, projects, cohort } = notice
  const nextStep =
    cohort === 'wsl1'
      ? wsl1DistroReason(distro, t)
      : cohort === 'switch-off'
        ? t(
            'wslMove.removalNotice.switchOff',
            'Turn on WSL distros as hosts, then move them to the {{distro}} host.',
            { distro }
          )
        : t(
            'wslMove.removalNotice.declined',
            'Move them to the {{distro}} host to keep using them in Orca.',
            { distro }
          )
  const act = (): void => {
    if (cohort === 'wsl1') {
      void window.api.ui
        .writeClipboardText(wslSetVersion2Command(distro))
        .then(() => toast.success(t('wslMove.removalNotice.copied', 'Command copied')))
      return
    }
    if (cohort === 'switch-off') {
      void useAppStore.getState().updateSettings({ experimentalWslHosts: true })
      return
    }
    setBusy(true)
    void moveWslBridgeDistro(distro).finally(() => setBusy(false))
  }
  return (
    <section
      aria-label={t(
        'wslMove.removalNotice.label',
        'WSL projects opened from Windows in {{distro}}',
        { distro }
      )}
      data-testid="wsl-bridge-removal-notice"
      className="mx-2 mb-2 shrink-0 rounded-md border border-border bg-worktree-sidebar-accent/40 p-2.5 text-worktree-sidebar-foreground"
    >
      <div className="flex items-start gap-2">
        <Info className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs font-semibold leading-snug">
            {projects === 1
              ? t(
                  'wslMove.removalNotice.titleOne',
                  '1 project in {{distro}} is opened from Windows',
                  {
                    distro
                  }
                )
              : t(
                  'wslMove.removalNotice.titleMany',
                  '{{n}} projects in {{distro}} are opened from Windows',
                  { n: projects, distro }
                )}
          </p>
          <p className="text-xs leading-snug text-muted-foreground">
            {t(
              'wslMove.removalNotice.why',
              'A future update stops opening WSL projects from Windows. Your files stay where they are.'
            )}{' '}
            {nextStep}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="xs" onClick={act} disabled={busy}>
              {cohort === 'wsl1'
                ? t('wslMove.removalNotice.copyCommand', 'Copy command')
                : cohort === 'switch-off'
                  ? t('wslMove.removalNotice.turnOn', 'Turn on WSL hosts')
                  : t('wslMove.bridgePrompt.move', 'Move…')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => dismiss(notice.key)}
            >
              {t('wslMove.removalNotice.dismiss', 'Dismiss')}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

/** Sidebar heads-up, one per distro, that a future update removes the old `\\wsl.localhost` bridge. */
export default function WslBridgeRemovalNotices(): React.JSX.Element | null {
  const repos = useAppStore((s) => s.repos)
  const folders = useAppStore(selectFolderWorkspaces)
  const settingOn = useAppStore((s) => isWslHostsSettingOn(s.settings))
  const acceptsNewWork = useWslHostsAcceptNewWork()
  const legacyIds = useAppStore((s) => s.settings?.wslDriveLegacyGitRepoIds ?? EMPTY)
  const dismissed = useAppStore((s) => s.settings?.wslBridgeRemovalNoticesDismissed ?? EMPTY)
  const records = useWslMoveOrchestratorStatus((s) => s.records)
  const recordsLoaded = useWslMoveOrchestratorStatus((s) => s.choicesLoaded)
  const catalog = useMemo(
    () => ({
      repos,
      folders: folders ?? [],
      settings: { wslDriveLegacyGitRepoIds: legacyIds }
    }),
    [repos, folders, legacyIds]
  )
  const hasBridge = useMemo(() => wslBridgeDistros(catalog).size > 0, [catalog])
  const wsl1Distros = useWsl1Distros(hasBridge)
  const notices = useMemo(
    () =>
      wslBridgeRemovalNotices({
        ...catalog,
        settingOn,
        acceptsNewWork,
        records,
        recordsLoaded,
        wsl1Distros,
        dismissed
      }),
    [catalog, settingOn, acceptsNewWork, records, recordsLoaded, wsl1Distros, dismissed]
  )
  if (notices.length === 0) {
    return null
  }
  return (
    <>
      {notices.map((notice) => (
        <NoticeCard key={notice.key} notice={notice} />
      ))}
    </>
  )
}
