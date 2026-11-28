import { api } from './api'
import type { UploadedFile } from '../form/schema'

export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const MAX_FILE_LABEL = '4 MB'

export async function uploadBriefFile(draftId: string, file: File, kind: UploadedFile['kind']): Promise<UploadedFile> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than ${MAX_FILE_LABEL}.`)
  if (file.size === 0) throw new Error(`${file.name} is empty.`)
  const params = new URLSearchParams({ draft: draftId, kind, name: file.name })
  try {
    return await api<UploadedFile>(`/api/upload?${params}`, {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': 'application/octet-stream' },
    })
  } catch (e) {
    throw new Error((e as Error).message || `${file.name} could not be uploaded.`)
  }
}

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`
