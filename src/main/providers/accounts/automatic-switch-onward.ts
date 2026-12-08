import { getOptionalEmailAccountInlineLabel } from '../../../shared/agent-accounts/managed-account-display-names'
import type { OrderedAccountProvider } from '../../../shared/agent-accounts/provider-account-order'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import {
  automaticAccountSwitchAfter,
  readAutomaticAccountSwitchHandledCuts,
  type AutomaticAccountSwitchProvider,
  type AutomaticAccountSwitchSettings
} from '../../../shared/settings/host-owned-settings'
import { AGY_HOST_SELECTION } from '../../antigravity/agy-account-selection'
import {
  usageLimitContinueIdentity,
  type HostUsageLimitCut
} from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-chain'
import { usageLimitCutLaunch } from '../../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-relaunch'
import { hostSelectionId } from './host-account-mutation-queue'
import {
  markAntigravityVaultAccountSignedOut,
  stopOnwardSwitchCuts,
  type AccountSwitchSettings,
  type AutomaticAccountSwitchSkipReason
} from './automatic-switch-reason'
import type {
  AutomaticAccountSwitchCut,
  AutomaticAccountSwitchSkip,
  AutomaticSwitchAdapter,
  AutomaticSwitchProvider
} from './automatic-switch-adapter'

export const automaticSwitchOutMarker = (cutId: string, accountId: string): string =>
  `${cutId}:out:${accountId}`

export const automaticSwitchStopMarker = (cutId: string): string => `${cutId}:stop`

export const countAutomaticSwitchOutMarkers = (handled: ReadonlySet<string>, cutId: string) =>
  [...handled].filter((entry) => entry.startsWith(`${cutId}:out:`)).length

export function isOnwardSwitchCutEligible(
  handled: ReadonlySet<string>,
  cutId: string,
  accountId: string,
  accountCount?: number
): boolean {
  const maxHops = accountCount === undefined ? 3 : Math.min(3, Math.max(0, accountCount - 1))
  return (
    handled.has(cutId) &&
    !handled.has(automaticSwitchStopMarker(cutId)) &&
    !handled.has(automaticSwitchOutMarker(cutId, accountId)) &&
    countAutomaticSwitchOutMarkers(handled, cutId) < maxHops
  )
}

export const resolveOnwardHostAccount = (
  settings: AutomaticAccountSwitchSettings,
  provider: AutomaticAccountSwitchProvider,
  selectedId: string | null | undefined,
  cutId: string,
  failedAccountId: string | undefined,
  accountCount?: number
): string | undefined =>
  selectedId &&
  (failedAccountId === undefined || failedAccountId === selectedId) &&
  isOnwardSwitchCutEligible(
    readAutomaticAccountSwitchHandledCuts(settings, provider),
    cutId,
    selectedId,
    accountCount
  )
    ? selectedId
    : undefined

export function isSignedOutContinueBlockedOnHost(
  settings: AutomaticAccountSwitchSettings,
  provider: AutomaticAccountSwitchProvider,
  selectedId: string | null | undefined,
  authAt: number,
  signedOutAt: number,
  failedAccountId: string | undefined,
  cutId: string
): boolean {
  if (failedAccountId !== undefined) {
    return selectedId === failedAccountId && authAt <= signedOutAt
  }
  const handled = readAutomaticAccountSwitchHandledCuts(settings, provider)
  return (
    authAt <= signedOutAt &&
    automaticAccountSwitchAfter(settings, provider) < signedOutAt &&
    !(
      selectedId &&
      countAutomaticSwitchOutMarkers(handled, cutId) > 0 &&
      !handled.has(automaticSwitchOutMarker(cutId, selectedId))
    )
  )
}

export function onwardAdapterMethods(
  provider: OrderedAccountProvider | 'antigravity',
  settings: () => AccountSwitchSettings,
  launchAccountId?: (record: AgentSessionRecord) => string | undefined
): Pick<AutomaticSwitchAdapter, 'holdsAcquire' | 'onwardAccount' | 'isSignedOutContinueBlocked'> {
  const readSelected = (s: AccountSwitchSettings, record: AgentSessionRecord) => {
    if (provider === 'antigravity') {
      const id = launchAccountId?.(record)
      return { id, authAt: (id ? AGY_HOST_SELECTION.updatedAt(id) : undefined) ?? 0 }
    }
    const id = hostSelectionId(provider, s)
    const accounts = provider === 'claude' ? s.claudeManagedAccounts : s.codexManagedAccounts
    return {
      id,
      authAt: accounts?.find((a) => a.id === id)?.lastAuthenticatedAt ?? 0,
      count: accounts?.length ?? 0
    }
  }
  return {
    ...(provider === 'antigravity' ? { holdsAcquire: true } : {}),
    onwardAccount: (cutId, record, failedId) => {
      const s = settings()
      const target =
        provider === 'antigravity'
          ? { id: AGY_HOST_SELECTION.target(), count: undefined }
          : readSelected(s, record)
      return resolveOnwardHostAccount(s, provider, target.id, cutId, failedId, target.count)
    },
    isSignedOutContinueBlocked: (record, signedOutAt, failedId, cutId) => {
      const s = settings()
      const { id, authAt } = readSelected(s, record)
      return isSignedOutContinueBlockedOnHost(s, provider, id, authAt, signedOutAt, failedId, cutId)
    }
  }
}

export function buildOnwardSwitchCut(
  id: string,
  record: AgentSessionRecord,
  cut: HostUsageLimitCut & { turnEndedAt: number },
  cutId: string,
  adapter: AutomaticSwitchAdapter | undefined
): AutomaticAccountSwitchCut | undefined {
  if (!cut.signedOut) {
    return undefined
  }
  const failedLaunch = usageLimitCutLaunch(record.launchedAccount, cut.signedOut.fence)
  const onwardAccountId = adapter?.onwardAccount?.(cutId, record, failedLaunch.accountId)
  const cutLaunch = usageLimitCutLaunch(record.launchedAccount, cut.fence)
  if (
    !onwardAccountId ||
    (cutLaunch.accountId !== undefined && onwardAccountId === cutLaunch.accountId)
  ) {
    return undefined
  }
  return {
    id,
    record,
    cut,
    home: failedLaunch.home ?? record.accountHome,
    launchedAccountId: onwardAccountId,
    onward: { accountId: onwardAccountId, signedOutAt: cut.signedOut.at }
  }
}

export function onwardSwitchMeta(
  onward: boolean,
  handled: ReadonlySet<string>,
  cuts: readonly AutomaticAccountSwitchCut[],
  cutIdOf: (cut: AutomaticAccountSwitchCut) => string,
  fromLabel: string | undefined
): { onwardFrom?: string; onwardHop?: number } {
  return onward
    ? {
        ...(fromLabel ? { onwardFrom: fromLabel } : {}),
        onwardHop:
          Math.max(...cuts.map((e) => countAutomaticSwitchOutMarkers(handled, cutIdOf(e)))) + 1
      }
    : {}
}

export function filterManagedSwitchCuts(
  cuts: readonly AutomaticAccountSwitchCut[],
  after: number,
  now: number,
  id: string | null,
  accountCount: number,
  handled: ReadonlySet<string>,
  cutIdOf: (cut: AutomaticAccountSwitchCut) => string,
  cutResetAt: (cut: AutomaticAccountSwitchCut['cut'], now: number) => number,
  isCurrent: (cut: AutomaticAccountSwitchCut) => boolean
): { onward: boolean; pending: AutomaticAccountSwitchCut[] } {
  const eligible = cuts.filter((c) => {
    if (
      c.cut.chain !== 0 ||
      c.cut.turnEndedAt <= after ||
      c.cut.turnEndedAt > now ||
      !isCurrent(c)
    ) {
      return false
    }
    return c.onward
      ? id !== null &&
          c.onward.accountId === id &&
          isOnwardSwitchCutEligible(handled, cutIdOf(c), id, accountCount)
      : cutResetAt(c.cut, now) > now &&
          (c.launchedAccountId === undefined || c.launchedAccountId === id) &&
          !handled.has(cutIdOf(c))
  })
  const onward = eligible.some((c) => c.onward !== undefined)
  return { onward, pending: eligible.filter((c) => Boolean(c.onward) === onward) }
}

export async function prepareAgyOnwardCut(
  ctx: {
    trigger: AutomaticAccountSwitchCut
    cutId: string
    source: string
    handled: ReadonlySet<string>
    snapshot: {
      selected: { email: string | null; displayName?: string; updatedAt: number }
      accountCount: number
    }
    service: Parameters<typeof markAntigravityVaultAccountSignedOut>[0]
    stillValid: () => boolean
  },
  deps: {
    settings: () => AccountSwitchSettings
    saveState: (
      patch: Pick<AutomaticAccountSwitchSettings, 'automaticAccountSwitchHandledCuts'>
    ) => void
    flushState: () => Promise<void>
  },
  onSettingsUpdated: () => void,
  reasons: AutomaticAccountSwitchSkip[]
) {
  const { trigger, cutId, source, handled, snapshot, service, stillValid } = ctx
  if (!trigger.onward) {
    return {
      skip: false as const,
      pushReason: async (reason: AutomaticAccountSwitchSkipReason) => {
        reasons.push({ cut: trigger, reason })
      }
    }
  }
  const hop = countAutomaticSwitchOutMarkers(handled, cutId) + 1
  if (
    !isOnwardSwitchCutEligible(handled, cutId, source, snapshot.accountCount) ||
    snapshot.selected.updatedAt > trigger.onward.signedOutAt ||
    (await markAntigravityVaultAccountSignedOut(service, source, trigger.onward.signedOutAt)) !==
      true ||
    !stillValid()
  ) {
    return { skip: true as const }
  }
  const label = getOptionalEmailAccountInlineLabel(snapshot.selected, 'Google account')
  return {
    skip: false as const,
    hop,
    label,
    pushReason: async (reason: AutomaticAccountSwitchSkipReason) => {
      reasons.push(
        ...stopOnwardSwitchCuts(
          deps.settings(),
          'antigravity',
          [trigger],
          () => cutId,
          reason,
          label,
          hop,
          deps.saveState
        ).reasons
      )
      onSettingsUpdated()
      await deps.flushState()
    }
  }
}

export function isSignedOutContinueAllowed(
  host: {
    store: { getRecord: (id: string) => AgentSessionRecord | null }
    usageLimitAutoContinue?: {
      automaticSwitchAdapters?: ReadonlyMap<AutomaticSwitchProvider, AutomaticSwitchAdapter>
      launchAccountId?: (record: AgentSessionRecord) => string | undefined
    }
  },
  id: string,
  cut: HostUsageLimitCut
): boolean {
  if (!cut.signedOut) {
    return true
  }
  const record = host.store.getRecord(id)
  if (!record) {
    return false
  }
  const failedId = usageLimitCutLaunch(record.launchedAccount, cut.signedOut.fence).accountId
  const adapter = host.usageLimitAutoContinue?.automaticSwitchAdapters?.get(record.provider)
  return adapter?.isSignedOutContinueBlocked
    ? !adapter.isSignedOutContinueBlocked(
        record,
        cut.signedOut.at,
        failedId,
        `${id}:${usageLimitContinueIdentity(cut)}`
      )
    : failedId === undefined || host.usageLimitAutoContinue?.launchAccountId?.(record) !== failedId
}
