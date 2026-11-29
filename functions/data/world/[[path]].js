// The whole-world games' data (/data/world/...): only for accounts with access.
// The files themselves are in a folder with a random name (see scripts/lib/world-folder.js).

import { currentUser, hasWorld } from '../../../server/session.js';
import { WORLD_FOLDER } from '../../../server/world-folder.js';

const refuse = (status, error) => new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) { // every method, so none slips past the check
  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, 'method');
  const url = new URL(request.url);
  const file = url.pathname.match(/^\/data\/world\/((?:[a-z0-9-]+\/)?[A-Za-z0-9-]+(?:\.topo)?\.json)$/)?.[1];
  if (!file) return refuse(404, 'not-found');
  let user = null;
  try { user = await currentUser(request, env); } catch (err) { console.error(err); }
  if (!hasWorld(user)) return refuse(403, 'locked');

  const asset = await env.ASSETS.fetch(new Request(new URL(`/${WORLD_FOLDER}/${file}`, url), { method: request.method }));
  if (!asset.ok || !(asset.headers.get('Content-Type') || '').includes('json')) return refuse(404, 'not-found');
  return new Response(asset.body, {
    headers: {
      'Content-Type': 'application/json',
      // Kept only in this visitor's browser; the address changes when the file does (dataUrl in src/data.js)
      'Cache-Control': url.searchParams.has('v') ? 'private, max-age=604800' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
