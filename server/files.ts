// Upload rules shared by the API (and mirrored in the browser).
export const MAX_FILE_BYTES = 4 * 1024 * 1024 // Vercel functions accept request bodies up to 4.5 MB
export const MAX_FILES_PER_DRAFT = 30
export const MAX_UPLOADS_PER_IP_PER_HOUR = 80

const BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  heic: 'image/heic',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
  zip: 'application/zip',
  ai: 'application/postscript',
  eps: 'application/postscript',
  psd: 'image/vnd.adobe.photoshop',
}

/** Resolve a safe MIME type from the file extension; null if not allowed. */
export function mimeFor(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXT[ext] ?? null
}

/** Types that are safe to display inline in the browser. Everything else downloads. */
export const INLINE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])
