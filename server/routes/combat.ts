import { Router, Request, Response, NextFunction } from 'express';
import { authMiddleware, isGmOrAdmin } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware);

function requireGmOrAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || !isGmOrAdmin(req.user.role)) {
    res.status(403).json({ error: 'GM or Admin role required for Combat Console.' });
    return;
  }
  next();
}

router.use(requireGmOrAdmin);

function getBotInternalUrl(): string {
  return (process.env.BOT_INTERNAL_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
}

function getBotHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.BOT_API_KEY) {
    headers['x-bot-api-key'] = process.env.BOT_API_KEY;
  }
  return headers;
}

async function proxyToBot(
  res: Response,
  method: 'GET' | 'POST' | 'DELETE',
  botPath: string,
  body?: Record<string, unknown>
): Promise<void> {
  try {
    const botRes = await fetch(`${getBotInternalUrl()}${botPath}`, {
      method,
      headers: getBotHeaders(),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await botRes.text();
    let parsed: any = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { error: text || 'Invalid bot response' };
    }
    res.status(botRes.status).json(parsed);
  } catch (err: any) {
    res.status(503).json({
      error: `Could not reach Discord bot (${err?.message || 'offline'}).`,
      botOnline: false,
    });
  }
}

// GET /api/combat/state — Full GM combat snapshot (active encounters, presets, templates, conditions, weapons)
router.get('/state', async (req: Request, res: Response) => {
  const userId = encodeURIComponent(req.user!.discord_id);
  await proxyToBot(res, 'GET', `/internal/combat/state?userId=${userId}`);
});

// POST /api/combat/start
router.post('/start', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/start', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/end
router.post('/end', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/end', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/turn
router.post('/turn', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/turn', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/npc/add
router.post('/npc/add', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/npc/add', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/npc/edit
router.post('/npc/edit', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/npc/edit', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/npc/unhide-all
router.post('/npc/unhide-all', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/npc/unhide-all', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// POST /api/combat/npc/roll
router.post('/npc/roll', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/npc/roll', {
    ...req.body,
    userId: req.user!.discord_id,
    username: req.user!.username,
  });
});

// POST /api/combat/presets/save
router.post('/presets/save', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/presets/save', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// DELETE /api/combat/presets/:id
router.delete('/presets/:id', async (req: Request, res: Response) => {
  const id = encodeURIComponent(String(req.params.id || ''));
  const userId = encodeURIComponent(req.user!.discord_id);
  await proxyToBot(res, 'DELETE', `/internal/combat/presets/${id}?userId=${userId}`);
});

// POST /api/combat/templates
router.post('/templates', async (req: Request, res: Response) => {
  await proxyToBot(res, 'POST', '/internal/combat/templates', {
    ...req.body,
    userId: req.user!.discord_id,
  });
});

// DELETE /api/combat/templates/:id
router.delete('/templates/:id', async (req: Request, res: Response) => {
  const id = encodeURIComponent(String(req.params.id || ''));
  const userId = encodeURIComponent(req.user!.discord_id);
  await proxyToBot(res, 'DELETE', `/internal/combat/templates/${id}?userId=${userId}`);
});

export default router;
