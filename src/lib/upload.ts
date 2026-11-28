import { BUCKET, supabase } from './supabase'
import type { UploadedFile } from '../form/schema'

export const MAX_FILE_BYTES = 15 * 1024 * 1024

const safeName = (name: string) => {
  const dot = name.lastIndexOf('.')
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'file'
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : ''
  return ext ? `${base}.${ext}` : base
}

export async function uploadBriefFile(
  draftId: string,
  file: File,
  kind: UploadedFile['kind'],
): Promise<UploadedFile> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 15 MB.`)
  const path = `uploads/${draftId}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  })
  if (error) {
    const msg = /mime|type/i.test(error.message)
      ? `${file.name}: this file type is not supported.`
      : /size|large/i.test(error.message)
        ? `${file.name} is too large.`
        : `${file.name} could not be uploaded. Please try again.`
    throw new Error(msg)
  }
  return { path, name: file.name, size: file.size, type: file.type, kind }
}

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`
