// Central configuration. Secrets are only ever read here, on the server.
const env = process.env

const int = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : d)

export const config = {
  port: int(env.PORT, 3000),
  production: env.NODE_ENV === 'production' || Boolean(env.VERCEL),
  databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || '',
  databaseSsl: env.DATABASE_SSL || '',
  google: {
    key: env.GOOGLE_MAPS_API_KEY || '',
    dailyLimit: int(env.GOOGLE_DAILY_SEARCH_LIMIT, 300),
  },
  gemini: {
    key: env.GEMINI_API_KEY || '',
    model: env.GEMINI_MODEL || 'gemini-2.5-flash',
    dailyLimit: int(env.GEMINI_DAILY_REQUEST_LIMIT, 500),
  },
  auth: {
    username: (env.APP_USERNAME || '').trim(),
    passwordHash: (env.APP_PASSWORD_HASH || '').trim(),
  },
}

export const integrations = () => ({
  google: Boolean(config.google.key),
  gemini: Boolean(config.gemini.key),
  database: Boolean(config.databaseUrl),
})
