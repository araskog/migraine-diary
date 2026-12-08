import { runKeepWarm } from './keep-warm.mjs'

export default {
  async scheduled(_controller, env) {
    const healthUrl =
      env.HEALTH_URL ?? 'https://migraine-diary.pages.dev/api/health/'
    await runKeepWarm(healthUrl)
  },
}