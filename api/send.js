// Fonction serverless Vercel : relaie un message du site vers le bot (panel).
// La clé secrète reste côté serveur (variable d'environnement Vercel), jamais dans le navigateur.
const hits = new Map(); // anti-spam simple (par instance) : 5 messages / minute / IP

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const key = process.env.SITE_API_KEY;
  const base = process.env.PANEL_URL || 'http://145.239.65.118:20010';
  if (!key) return res.status(500).json({ error: 'SITE_API_KEY non configurée sur Vercel' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Trop de messages, réessaie dans une minute' });
  recent.push(now);
  hits.set(ip, recent);

  const text = String((req.body && req.body.text) || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Message vide' });

  try {
    const r = await fetch(`${base}/site-message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ text })
    });
    const data = await r.json().catch(() => ({}));
    return res.status(r.status).json(data);
  } catch (e) {
    return res.status(502).json({ error: 'Bot injoignable' });
  }
};
