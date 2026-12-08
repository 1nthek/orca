import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import {
  useWslHostServerFilesMissing,
  wslHostsAvailable
} from '../../runtime/hosts/wsl/use-wsl-hosts-enabled'

const WslBridgeRemovalNotices = lazy(() => import('./WslBridgeRemovalNotices'))

/** Loads the bridge removal heads-up only where WSL hosts exist (Windows), with the switch on or off. */
export function WslBridgeRemovalNoticeSlot(): React.JSX.Element | null {
  const serverFilesMissing = useWslHostServerFilesMissing()
  // Without the host server files there is no host to move to, so no next step to offer.
  if (!wslHostsAvailable() || serverFilesMissing) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <WslBridgeRemovalNotices />
    </Suspense>
  )
}
