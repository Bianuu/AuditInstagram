import { put, list, del } from '@vercel/blob';

const BLOB_PREFIX = 'igtracker';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(500).json({
      error: 'Vercel Blob nu este conectat. Activeaza-l din Vercel -> Storage -> Create Blob Store.',
    });
  }

  const expectedPin = process.env.APP_PIN;
  const providedPin = req.headers['x-app-pin'] || '';

  if (expectedPin && providedPin !== expectedPin) {
    return res.status(401).json({ error: 'PIN incorect.' });
  }

  try {
    const { blobs } = await list({ prefix: BLOB_PREFIX });
    blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

    if (req.method === 'GET') {
      if (blobs.length === 0) {
        return res.status(200).json({ initialized: false });
      }

      const response = await fetch(`${blobs[0].url}?t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await response.json();
      return res.status(200).json({ initialized: true, ...data });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

      if (body?.action === 'reset') {
        if (blobs.length > 0) {
          await del(blobs.map((b) => b.url));
        }
        return res.status(200).json({ initialized: false });
      }

      if (!Array.isArray(body?.followers) || typeof body?.following !== 'object') {
        return res.status(400).json({ error: 'Date invalide trimise catre server.' });
      }

      let oldState = null;
      if (blobs.length > 0) {
        const resp = await fetch(`${blobs[0].url}?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (resp.ok) {
          oldState = await resp.json();
        }
      }

      const newSnapshot = {
        uploadedAt: new Date().toISOString(),
        sourceName: body.sourceName || 'export',
        followers: body.followers,
        following: body.following,
        pending: typeof body.pending === 'object' && body.pending !== null ? body.pending : {},
      };

      const nextState = {
        vechi: oldState?.nou ? oldState.nou : newSnapshot,
        nou: newSnapshot,
      };

      await put(`${BLOB_PREFIX}.json`, JSON.stringify(nextState), {
        access: 'public',
        contentType: 'application/json',
      });

      if (blobs.length > 0) {
        await del(blobs.map((b) => b.url));
      }

      return res.status(200).json({ initialized: true, ...nextState });
    }

    return res.status(405).json({ error: 'Metoda nepermisa.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Eroare interna server.' });
  }
}
