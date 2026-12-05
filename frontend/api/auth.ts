import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
};

function readBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body as Record<string, unknown>);
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += String(chunk);
    });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const expected = (process.env.APP_ACCESS_PASSWORD || '').trim();
  if (!expected) {
    res.status(500).json({ ok: false, error: 'APP_ACCESS_PASSWORD is not configured on server' });
    return;
  }

  const body = await readBody(req);
  const password = String(body.password ?? '').trim();
  if (!password) {
    res.status(400).json({ ok: false, error: 'Password is required' });
    return;
  }

  const a = Buffer.from(password, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) {
    res.status(401).json({ ok: false, error: 'Invalid access password' });
    return;
  }

  const secret = (process.env.AUTH_SECRET || expected).trim();
  const issuedAt = Date.now().toString();
  const sig = crypto.createHmac('sha256', secret).update(issuedAt).digest('hex');
  res.status(200).json({ ok: true, token: `${issuedAt}.${sig}` });
}
