// Saves one solution file to your GitHub repo. The token stays on the server.
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
// "Linked List", "linked-list" and "LinkedLists" all count as the same topic
const same = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const EXT = ['cpp', 'java', 'py', 'js', 'c', 'cs', 'go'];

export default async function handler(req, res) {
  const { SYNC_KEY, GITHUB_TOKEN, GITHUB_REPO } = process.env;
  if (!SYNC_KEY || req.headers['x-sync-key'] !== SYNC_KEY) return res.status(401).json({ error: 'Wrong key' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!GITHUB_TOKEN || !GITHUB_REPO) return res.status(500).json({ error: 'GITHUB_TOKEN or GITHUB_REPO is not set' });

  const { topic, question, code, ext, replace } = req.body || {};
  let folder = slug(topic), name = slug(question);
  if (!folder || !name || !String(code || '').trim() || !EXT.includes(ext)) {
    return res.status(400).json({ error: 'Fill in topic, question and code' });
  }

  const headers = {
    Authorization: `Bearer ${GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsa-tracker'
  };

  // Reuse the topic folder if the repo already has one
  const base = `https://api.github.com/repos/${GITHUB_REPO}/contents`;
  const root = await fetch(`${base}/`, { headers });
  if (!root.ok && root.status !== 404) return res.status(502).json({ error: `GitHub error ${root.status}` });
  const list = root.ok ? await root.json() : [];
  const existing = list.find(i => i.type === 'dir' && same(i.name) === same(topic));
  if (existing) folder = existing.name;

  const path = `${folder}/${name}.${ext}`;
  const url = `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const found = await fetch(url, { headers });
  if (!found.ok && found.status !== 404) return res.status(502).json({ error: `GitHub error ${found.status}` });
  const sha = found.ok ? (await found.json()).sha : undefined;
  if (sha && !replace) return res.status(409).json({ error: 'File exists', path });

  const put = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `${sha ? 'Update' : 'Add'} ${path}`,
      content: Buffer.from(code, 'utf8').toString('base64'),
      sha
    })
  });
  const out = await put.json();
  if (!put.ok) return res.status(502).json({ error: `GitHub error ${put.status}: ${out.message}` });
  res.status(200).json({ path, link: out.content.html_url });
}