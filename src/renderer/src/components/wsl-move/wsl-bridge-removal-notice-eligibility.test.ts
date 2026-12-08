import { describe, expect, it } from 'vitest'
import type { WslMoveOrchestratorRecord } from '../../../../shared/wsl-move/wsl-move-orchestrator-types'
import {
  showsWslDriveGitRemovalNotice,
  withWslBridgeRemovalDismissal,
  wslBridgeRemovalNotices,
  type WslBridgeRemovalNoticeInput
} from './wsl-bridge-removal-notice-eligibility'

const record = (state: WslMoveOrchestratorRecord['state']): WslMoveOrchestratorRecord => ({
  distro: 'Ubuntu',
  state,
  attempts: 0,
  appVersion: '1',
  updatedAt: 0
})
const declined = record({
  kind: 'parked',
  reason: 'declined',
  cause: 'not-asked'
})

function input(overrides: Partial<WslBridgeRemovalNoticeInput> = {}): WslBridgeRemovalNoticeInput {
  return {
    settingOn: true,
    acceptsNewWork: true,
    recordsLoaded: true,
    records: {},
    repos: [
      { id: 'r1', path: '\\\\wsl.localhost\\Ubuntu\\home\\u\\a' },
      { id: 'win', path: 'C:\\src\\c' }
    ],
    folders: [{ id: 'f1', folderPath: '\\\\wsl$\\Ubuntu\\home\\u\\notes' }],
    settings: { wslDriveLegacyGitRepoIds: [] },
    wsl1Distros: new Set(),
    dismissed: [],
    ...overrides
  }
}

describe('wslBridgeRemovalNotices', () => {
  it("warns a distro whose move prompt got Don't ask again, offering Move", () => {
    expect(wslBridgeRemovalNotices(input({ records: { ubuntu: declined } }))).toEqual([
      {
        distro: 'Ubuntu',
        key: 'distro:ubuntu',
        projects: 2,
        cohort: 'declined'
      }
    ])
  })

  it('does not warn a distro that may still be asked or already moved', () => {
    expect(wslBridgeRemovalNotices(input())).toEqual([])
    expect(
      wslBridgeRemovalNotices(
        input({
          records: {
            ubuntu: record({ kind: 'parked', reason: 'not-now', until: 1 })
          }
        })
      )
    ).toEqual([])
    expect(
      wslBridgeRemovalNotices(
        input({
          records: {
            ubuntu: record({
              kind: 'parked',
              reason: 'declined',
              cause: 'released-here'
            })
          }
        })
      )
    ).toEqual([])
  })

  it('offers no Move while serve-only or before the records load', () => {
    expect(
      wslBridgeRemovalNotices(input({ records: { ubuntu: declined }, acceptsNewWork: false }))
    ).toEqual([])
    expect(
      wslBridgeRemovalNotices(input({ records: { ubuntu: declined }, recordsLoaded: false }))
    ).toEqual([])
  })

  it('warns bridge projects while the WSL hosts switch is off', () => {
    expect(wslBridgeRemovalNotices(input({ settingOn: false, acceptsNewWork: false }))).toEqual([
      {
        distro: 'Ubuntu',
        key: 'distro:ubuntu',
        projects: 2,
        cohort: 'switch-off'
      }
    ])
  })

  it('gives WSL 1 distros the conversion first, whatever the switch says', () => {
    const wsl1Distros = new Set(['ubuntu'])
    for (const settingOn of [true, false]) {
      expect(wslBridgeRemovalNotices(input({ wsl1Distros, settingOn }))).toEqual([
        { distro: 'Ubuntu', key: 'distro:ubuntu', projects: 2, cohort: 'wsl1' }
      ])
    }
  })

  it('stays away from a dismissed distro, in every cohort', () => {
    const dismissed = ['distro:ubuntu']
    expect(wslBridgeRemovalNotices(input({ records: { ubuntu: declined }, dismissed }))).toEqual([])
    expect(wslBridgeRemovalNotices(input({ settingOn: false, dismissed }))).toEqual([])
    expect(wslBridgeRemovalNotices(input({ wsl1Distros: new Set(['ubuntu']), dismissed }))).toEqual(
      []
    )
  })

  it('ignores Windows-drive projects, which name no distro', () => {
    expect(
      wslBridgeRemovalNotices(
        input({
          settingOn: false,
          repos: [{ id: 'win', path: 'C:\\src\\c' }],
          folders: []
        })
      )
    ).toEqual([])
  })
})

describe('showsWslDriveGitRemovalNotice', () => {
  it('warns a Windows-drive project on WSL Git until that project is dismissed', () => {
    expect(showsWslDriveGitRemovalNotice('p', [])).toBe(true)
    expect(showsWslDriveGitRemovalNotice('p', ['project:q', 'distro:p'])).toBe(true)
    expect(showsWslDriveGitRemovalNotice('p', ['project:p'])).toBe(false)
  })
})

describe('withWslBridgeRemovalDismissal', () => {
  it('saves a dismissal once', () => {
    expect(withWslBridgeRemovalDismissal(undefined, 'distro:ubuntu')).toEqual(['distro:ubuntu'])
    expect(withWslBridgeRemovalDismissal(['distro:ubuntu'], 'distro:ubuntu')).toEqual([
      'distro:ubuntu'
    ])
  })
})
