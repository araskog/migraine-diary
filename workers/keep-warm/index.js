import { runKeepWarm } from './keep-warm.mjs'

export default {
  async scheduled(_controller, env) {
    const warmUrl =
      env.WARM_URL ?? 'https://migraine-diary.pages.dev/api/session/'
    await runKeepWarm(warmUrl)
  },
}