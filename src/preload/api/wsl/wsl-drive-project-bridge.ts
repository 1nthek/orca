import { ipcRenderer } from 'electron'
import type {
  WslDriveProjectConversionResult,
  WslDriveProjectPreview,
  WslDriveProjectTarget
} from '../../../shared/wsl-move/wsl-drive-project-types'

/** Converting a WSL project on a Windows drive to Windows Git or Windows; main gates every call. */
export type WslDriveProjectApi = {
  /** `target` defaults to `windows-git`. */
  preview: (projectId: string, target?: WslDriveProjectTarget) => Promise<WslDriveProjectPreview>
  /** Checks again and prepares the repo; the caller saves the returned runtime preference. */
  convert: (request: {
    projectId: string
    alignLineEndings: boolean
    target?: WslDriveProjectTarget
  }) => Promise<WslDriveProjectConversionResult>
}

export const wslDriveProjectApi: WslDriveProjectApi = {
  preview: (projectId, target) => ipcRenderer.invoke('wslDriveProject:preview', projectId, target),
  convert: (request) => ipcRenderer.invoke('wslDriveProject:convert', request)
}
