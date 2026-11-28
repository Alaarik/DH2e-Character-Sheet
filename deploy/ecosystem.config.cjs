// PM2 configuration to run BOTH DH2e-Character-Sheet and DH2e-Discord-Bot on one VM
// Usage:
//   pm2 start ~/apps/DH2e-Character-Sheet/deploy/ecosystem.config.cjs
//   pm2 save
//   pm2 startup   (follow the printed sudo command so both survive VM reboots)

const path = require('path');
const HOME = process.env.HOME || '/home/' + process.env.USER;
const SHEET_DIR = path.join(HOME, 'apps', 'DH2e-Character-Sheet');
const BOT_DIR = path.join(HOME, 'apps', 'DH2e-Discord-Bot');
const SHARED_DB = path.join(SHEET_DIR, 'data', 'charsheet.db');

module.exports = {
  apps: [
    {
      name: 'dh2e-sheet',
      cwd: SHEET_DIR,
      script: 'dist/server/index.js',
      env: {
        NODE_ENV: 'production',
        PORT: '3001',
        DB_PATH: SHARED_DB,
        BOT_INTERNAL_URL: 'http://127.0.0.1:3002',
      },
      max_memory_restart: '400M',
      restart_delay: 3000,
    },
    {
      name: 'dh2e-bot',
      cwd: BOT_DIR,
      script: 'dist/index.js',
      env: {
        NODE_ENV: 'production',
        SHEET_DB_PATH: SHARED_DB,
        BOT_INTERNAL_PORT: '3002',
      },
      max_memory_restart: '350M',
      restart_delay: 3000,
    },
  ],
};
