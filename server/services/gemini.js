// Gemini API (generateContent) with structured JSON output. Server-side only.
// https://ai.google.dev/api/generate-content
import { config } from '../config.js'
import { useQuota } from '../db.js'
import { HttpError } from '../http.js'

const SYSTEM = `You are a careful business analyst assisting a Ghanaian web design agency (Baiden Creatives).
Rules you must always follow:
- Use ONLY the facts provided in the input. Never invent or guess phone numbers, emails, addresses, locations, ratings, websites or business names.
- If information is missing, say it is missing. Do not fill it in.
- Keep text concise, professional and factual.`

export const geminiAvailable = () => Boolean(config.gemini.key)

/**
 * Ask Gemini for JSON matching `schema` (OpenAPI-style subset supported by Gemini).
 */
export async function generateJson(prompt, schema, { temperature = 0.2 } = {}) {
  if (!config.gemini.key) throw new HttpError(503, 'Gemini API key is not configured.')
  await useQuota('gemini', config.gemini.dailyLimit)
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.gemini.model)}:generateContent`
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.gemini.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
      }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    throw new HttpError(502, 'Could not reach Gemini. Please try again.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new HttpError(res.status === 429 ? 429 : 502, `Gemini: ${data?.error?.message || `error ${res.status}`}`)
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(502, 'Gemini returned an unexpected response. Please try again.')
  }
}
