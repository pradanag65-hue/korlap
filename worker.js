import { onRequest } from './functions/api/laporan.js';

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/laporan') return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  }
};
