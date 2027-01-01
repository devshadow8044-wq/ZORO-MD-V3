// Proxy serverless function : le navigateur appelle /api/code (https, même origine),
// cette fonction relaie ensuite la requête vers le serveur Katabump (http) côté serveur.
// Ça évite le blocage "mixed content" (https -> http) et les soucis de CORS.
// Utilise le module natif "http" (pas fetch) pour éviter tout problème de compatibilité Node.

const http = require('http');
const { URL } = require('url');

const KATABUMP_BASE = process.env.KATABUMP_BASE_URL || 'http://51.75.118.169:20003';

function fetchKatabump(targetUrl) {
    return new Promise((resolve, reject) => {
        const req = http.get(targetUrl, { timeout: 8000 }, (upstreamRes) => {
            let body = '';
            upstreamRes.on('data', (chunk) => { body += chunk; });
            upstreamRes.on('end', () => {
                resolve({ statusCode: upstreamRes.statusCode || 502, body });
            });
        });
        req.on('timeout', () => { req.destroy(new Error('Katabump ne répond pas (timeout).')); });
        req.on('error', (err) => reject(err));
    });
}

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

    if (req.method === 'OPTIONS') return res.status(204).end();

    const number = req.query && req.query.number;
    if (!number) {
        return res.status(400).json({ error: 'Numéro WhatsApp manquant.' });
    }

    try {
        const target = new URL('/code', KATABUMP_BASE);
        target.searchParams.set('number', String(number));

        const { statusCode, body } = await fetchKatabump(target.toString());

        let data;
        try { data = JSON.parse(body); }
        catch (_) {
            return res.status(502).json({ error: "Server (Katabump) a renvoyé une réponse invalide." });
        }

        return res.status(statusCode).json(data);
    } catch (err) {
        return res.status(502).json({ error: 'Server (Katabump) injoignable : ' + err.message });
    }
};
