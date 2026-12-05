import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Import routes
import authRoutes from './auth.js';
import characterRoutes from './routes/characters.js';
import weaponsRoutes from './routes/weapons.js';
import armorRoutes from './routes/armor.js';
import powerRoutes from './routes/powers.js';
import talentRoutes from './routes/talents.js';
import chargenRoutes from './routes/chargen.js';
import gearRoutes from './routes/gear.js';
import botRoutes from './routes/bot.js';
import adminRoutes from './routes/admin.js';
import rollRoutes from './routes/rolls.js';
import combatRoutes from './routes/combat.js';
import requisitionRoutes from './routes/requisition.js';

// Initialize
dotenv.config();

// Refuse to run with DEV_MODE enabled in production
if (process.env.NODE_ENV === 'production' && process.env.DEV_MODE === 'true') {
  console.error('[Server] FATAL: DEV_MODE=true is not allowed when NODE_ENV=production. Aborting startup.');
  process.exit(1);
}

import './db.js'; // Initialize database on startup
import { syncEnvAdminsToDb } from './middleware/auth.js';
import { PORTRAITS_DIR } from './portraitStorage.js';

syncEnvAdminsToDb();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.basename(path.dirname(__dirname)) === 'dist'
  ? path.resolve(__dirname, '..', '..')
  : path.resolve(__dirname, '..');
const app = express();
const PORT = parseInt(process.env.PORT || process.env.SERVER_PORT || '3001');

// Middleware
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1.5mb' }));
app.use(cookieParser());

// Routes
app.use('/auth', authRoutes);
app.use('/api/characters', characterRoutes);
app.use('/api/weapons', weaponsRoutes);
app.use('/api/armor', armorRoutes);
app.use('/api/powers', powerRoutes);
app.use('/api/talents', talentRoutes);
app.use('/api/chargen', chargenRoutes);
app.use('/api/gear', gearRoutes);
app.use('/api/bot', botRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/rolls', rollRoutes);
app.use('/api/combat', combatRoutes);
app.use('/api/requisition', requisitionRoutes);

// Static uploaded portraits — content-hashed filenames, immutable 1-year cache, strict content-type headers
app.use('/uploads/portraits', express.static(PORTRAITS_DIR, {
  maxAge: '365d',
  immutable: true,
  index: false,
  fallthrough: true,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  },
}), (_req, res) => {
  res.status(404).end();
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// In production, serve the Vite build
if (process.env.NODE_ENV === 'production') {
  const clientDist = path.join(REPO_ROOT, 'dist');
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] Running at http://0.0.0.0:${PORT}`);
  console.log(`[Server] DEV_MODE=${process.env.DEV_MODE === 'true' ? 'ON (mock auth)' : 'OFF'}`);
});
