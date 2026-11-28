// Mirrors the SSL rules in server/db.ts.
export function sslFor(url) {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /host=\//.test(url)
  const mode = process.env.DATABASE_SSL
  return local || mode === 'disable' ? false : mode === 'no-verify' ? { rejectUnauthorized: false } : true
}
