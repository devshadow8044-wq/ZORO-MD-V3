// Proxy serverless function: le navigateur appelle /api/code (https, même origine),
// cette fonction relaie ensuite la requête vers le serveur Katabump (http) côté serveur.
// Ça évite le blocage "mixed content" (https -> http) et les soucis de CORS.

const KATABUMP_BASE = process.env.KATABUMP_BASE_URL || 'http://51.75.118.169:20003';

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

    if (req.method === 'OPTIONS') return res.status(204).end();

    const { number } = req.query;
    if (!number) {
        return res.status(400).json({ error: 'Missing "number" query parameter.' });
    }

    try {
        const target = `${KATABUMP_BASE}/code?number=${encodeURIComponent(number)}`;
        const upstream = await fetch(target, { headers: { Accept: 'application/json' } });
        const text = await upstream.text();

        let data;
        try { data = JSON.parse(text); }
        catch (_) {
            return res.status(502).json({ error: 'Bot server did not return valid JSON.' });
        }

        return res.status(upstream.status).json(data);
    } catch (err) {
        return res.status(502).json({ error: 'Impossible de contacter le serveur bot (Katabump). ' + err.message });
    }
};
