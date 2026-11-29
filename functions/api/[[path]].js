// Cloudflare Pages runs this for every address under /api/. The code is in server/api.js.
import { handleApi } from '../../server/api.js';

export const onRequest = ({ request, env }) => handleApi(request, env);
