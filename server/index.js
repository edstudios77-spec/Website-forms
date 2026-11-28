// Local / traditional server entry point.
import app from './app.js'
import { config } from './config.js'

app.listen(config.port, () => {
  console.log(`Prospecting HQ running on http://localhost:${config.port}`)
  if (!config.google.key) console.log('Demo mode: GOOGLE_MAPS_API_KEY not set, Google searches return labelled sample data.')
  if (!config.gemini.key) console.log('GEMINI_API_KEY not set: AI features use the rules-based engine.')
})
