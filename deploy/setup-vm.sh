#!/usr/bin/env bash
# Bootstrap script for Ubuntu 24.04 on Google Cloud e2-micro (Always Free)
# Installs: 2GB swap, Node.js 22 LTS, build tools (for better-sqlite3), PM2, Caddy, and daily SQLite backup cron.
set -euo pipefail

echo "=== 1. Creating 2 GB Swap File (prevents OOM during builds on 1 GB RAM) ==="
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  echo 'vm.swappiness=20' | sudo tee -a /etc/sysctl.conf
  sudo sysctl -p
else
  echo "Swapfile already exists, skipping."
fi

echo "=== 2. Installing System Packages & Build Tools ==="
sudo apt-get update
sudo apt-get install -y curl git build-essential python3 sqlite3 debian-keyring debian-archive-keyring apt-transport-https

echo "=== 3. Installing Node.js 22 LTS ==="
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v)" != v22* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v
npm -v

echo "=== 4. Installing PM2 Process Manager ==="
sudo npm install -g pm2

echo "=== 5. Installing Caddy (Automatic Free HTTPS Reverse Proxy) ==="
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update
  sudo apt-get install -y caddy
fi

echo "=== 6. Setting Up App Directory & Daily SQLite Backup Cron ==="
mkdir -p ~/apps ~/backups

# Add daily 4:00 AM SQLite hot backup (keeps last 14 days)
CRON_JOB='0 4 * * * [ -f ~/apps/DH2e-Character-Sheet/data/charsheet.db ] && sqlite3 ~/apps/DH2e-Character-Sheet/data/charsheet.db ".backup ~/backups/charsheet-$(date +\%F).db" && find ~/backups -name "charsheet-*.db" -mtime +14 -delete'
(crontab -l 2>/dev/null | grep -v 'charsheet.db' ; echo "$CRON_JOB") | crontab -

echo ""
echo "✅ VM bootstrap complete!"
echo "Next steps:"
echo "  1. Clone DH2e-Character-Sheet and DH2e-Discord-Bot into ~/apps/"
echo "  2. Create .env files in both repos"
echo "  3. Build both repos & start with: pm2 start ~/apps/DH2e-Character-Sheet/deploy/ecosystem.config.cjs"
echo "  4. Configure /etc/caddy/Caddyfile with your domain and run: sudo systemctl reload caddy"
