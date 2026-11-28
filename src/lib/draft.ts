import type { Answers } from '../form/schema'

const KEY = 'bc.brief.draft.v1'

export type Draft = {
  draftId: string
  step: number
  answers: Answers
  savedAt: string
}

export function newDraft(): Draft {
  return { draftId: crypto.randomUUID(), step: 0, answers: {}, savedAt: new Date().toISOString() }
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    if (!d || typeof d.draftId !== 'string' || typeof d.answers !== 'object') return null
    return d
  } catch {
    return null
  }
}

export function saveDraft(d: Draft): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...d, savedAt: new Date().toISOString() }))
    return true
  } catch {
    return false
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* storage unavailable */
  }
}
