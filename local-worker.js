import { serve } from './worker.js'

export default {
  fetch(request, env) {
    const local = new URL(request.url).hostname === '127.0.0.1'
    return serve(request, env, local ? 'local-development' : null)
  },
}
