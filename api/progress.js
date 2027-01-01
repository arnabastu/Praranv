import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
});

export default async function handler(req, res) {
  if (!process.env.SYNC_KEY || req.headers['x-sync-key'] !== process.env.SYNC_KEY) {
    return res.status(401).json({ error: 'Wrong key' });
  }
  if (req.method !== 'POST') return res.status(405).end();

  const incoming = req.body?.items || {};
  const stored = (await redis.hgetall('progress')) || {};
  const newer = {};

  for (const [field, item] of Object.entries(incoming)) {
    if (!/^(done|star|note|day|rev):[\w-]+$/.test(field) || typeof item?.t !== 'number') continue;
    if (!stored[field] || item.t > stored[field].t) {
      newer[field] = { v: item.v, t: item.t };
    }
  }

  if (Object.keys(newer).length) await redis.hset('progress', newer);
  res.status(200).json({ items: { ...stored, ...newer } });
}