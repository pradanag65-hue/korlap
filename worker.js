import { onRequest } from './functions/api/laporan.js';
import { kirimPengingat } from './pengingat.js';

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/laporan') return onRequest({ request, env });
    return env.ASSETS.fetch(request);
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(kirimPengingat(env, event).then(h => console.log('pengingat', event.cron, JSON.stringify(h))).catch(e => console.log('pengingat GAGAL', String(e))));
  }
};
