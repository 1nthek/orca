/**
 * Who gets the heads-up that a future update removes the old `\\wsl.localhost` bridge, and which
 * next step it offers. Pure: decided from state the window already holds.
 */
import type { WslMoveOrchestratorRecord } from '../../../../shared/wsl-move/wsl-move-orchestrator-types'
import {
  wslBridgeDistros,
  wslBridgeProjectCount,
  type WslBridgeMovePromptInput
} from './wsl-bridge-move-prompt-eligibility'

/** `wsl1`: convert the distro first; `switch-off`: turn WSL hosts on; `declined`: Move…. */
export type WslBridgeRemovalCohort = 'wsl1' | 'switch-off' | 'declined'

export type WslBridgeRemovalNotice = {
  distro: string
  /** The key its dismissal is saved under. */
  key: string
  projects: number
  cohort: WslBridgeRemovalCohort
}

export type WslBridgeRemovalNoticeInput = Pick<
  WslBridgeMovePromptInput,
  'repos' | 'folders' | 'settings' | 'records' | 'recordsLoaded'
> & {
  /** The user's WSL hosts switch. */
  settingOn: boolean
  /** The switch on and not serve-only, so Move… can run. */
  acceptsNewWork: boolean
  /** Keys (see `wslMoveOrchestratorDistroKey`) of distros the registry reports as WSL 1. */
  wsl1Distros: ReadonlySet<string>
  /** Saved dismissals (`wslBridgeRemovalDistroNoticeKey`, `wslDriveGitRemovalNoticeKey`). */
  dismissed: readonly string[]
}

export function wslBridgeRemovalDistroNoticeKey(distroKey: string): string {
  return `distro:${distroKey}`
}

export function wslDriveGitRemovalNoticeKey(projectId: string): string {
  return `project:${projectId}`
}

/** Only the move prompt's "Don't ask again"; other declines came from a move the user undid. */
function declinedPrompt(record: WslMoveOrchestratorRecord | undefined): boolean {
  const state = record?.state
  return state?.kind === 'parked' && state.reason === 'declined' && state.cause === 'not-asked'
}

function cohortFor(input: WslBridgeRemovalNoticeInput, key: string): WslBridgeRemovalCohort | null {
  // WSL 1 can't be a host whatever the switch says, so converting comes first.
  if (input.wsl1Distros.has(key)) {
    return 'wsl1'
  }
  if (!input.settingOn) {
    return 'switch-off'
  }
  // Serve-only can't move anything yet, so there is no next step to offer.
  if (input.acceptsNewWork && input.recordsLoaded && declinedPrompt(input.records[key])) {
    return 'declined'
  }
  return null
}

/** One notice per distro whose bridge projects the removal would strand, until dismissed. */
export function wslBridgeRemovalNotices(
  input: WslBridgeRemovalNoticeInput
): WslBridgeRemovalNotice[] {
  const dismissed = new Set(input.dismissed)
  const notices: WslBridgeRemovalNotice[] = []
  for (const [distroKey, distro] of wslBridgeDistros(input)) {
    const key = wslBridgeRemovalDistroNoticeKey(distroKey)
    if (dismissed.has(key)) {
      continue
    }
    const cohort = cohortFor(input, distroKey)
    const projects = cohort ? wslBridgeProjectCount(input, distro) : 0
    if (cohort && projects > 0) {
      notices.push({ distro, key, projects, cohort })
    }
  }
  return notices
}

/** A Windows-drive project still on WSL Git (fully, or for workspace commands) gets it until dismissed. */
export function showsWslDriveGitRemovalNotice(
  projectId: string,
  dismissed: readonly string[]
): boolean {
  return !dismissed.includes(wslDriveGitRemovalNoticeKey(projectId))
}

/** Adds a dismissal once; the saved list only grows by the user's clicks. */
export function withWslBridgeRemovalDismissal(
  dismissed: readonly string[] | undefined,
  key: string
): string[] {
  const current = dismissed ?? []
  return current.includes(key) ? [...current] : [...current, key]
}
