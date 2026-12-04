#!/bin/bash
# =====================================================================
# shared-memory VPS Deployment - Standalone Script
# Run on VPS: curl -sSL https://raw.githubusercontent.com/nvafandi/shared-memory/feature/redis-ui-v2/deploy_vps_standalone.sh | sudo bash
# =====================================================================

set -euo pipefail

# ========== CONFIGURATION ==========
GITHUB_REPO="https://github.com/nvafandi/shared-memory.git"
BRANCH="feature/redis-ui-v2"
PROJECT_DIR="/opt/shared-memory"
COMPOSE_FILE="docker-compose.prod.yml"

DOMAIN_REDIS="redis.nurvan.web.id"
DOMAIN_GRAPH="graph.nurvan.web.id"
EMAIL="admin@nurvan.web.id"

CLOUDFLARED_TUNNEL_ID="719c5fa3-1828-4dae-93f1-9bc633808911"
CLOUDFLARED_TUNNEL_NAME="9router-nurvan"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() { echo -e "${GREEN}[+]${NC} $*"; }
warn() { echo -e "${YELLOW}[!]${NC} $*"; }
error() { echo -e "${RED}[x]${NC} $*"; }
info() { echo -e "${BLUE}[i]${NC} $*"; }

# ========== CHECK ROOT ==========
if [ "$EUID" -ne 0 ]; then
    error "Please run as root: sudo bash $0"
    exit 1
fi

# ========== BANNER ==========
echo "========================================"
echo "  shared-memory VPS Deployment"
echo "========================================"
echo "Redis Commander:  $DOMAIN_REDIS"
echo "Memory Graph UI:  $DOMAIN_GRAPH"
echo "Project dir:      $PROJECT_DIR"
echo "Branch:           $BRANCH"
echo "Tunnel:           $CLOUDFLARED_TUNNEL_NAME ($CLOUDFLARED_TUNNEL_ID)"
echo ""

# ========== 1. INSTALL DEPENDENCIES ==========
log "Installing dependencies..."
apt-get update -qq
apt-get install -y -qq git docker.io docker-compose-plugin curl gnupg2 ca-certificates 2>/dev/null

# Start docker
systemctl enable --now docker

# ========== 2. CLONE/UPDATE REPO ==========
log "Setting up project directory..."
mkdir -p "$PROJECT_DIR"
cd "$PROJECT_DIR"

if [ -d ".git" ]; then
    info "Updating existing repository..."
    git fetch origin
    git checkout "$BRANCH" 2>/dev/null || git checkout -b "$BRANCH" "origin/$BRANCH"
    git pull origin "$BRANCH"
else
    info "Cloning repository..."
    git clone -b "$BRANCH" "$GITHUB_REPO" .
fi

# ========== 3. INSTALL CLOUDFLARED ==========
log "Installing cloudflared..."
if ! command -v cloudflared &> /dev/null; then
    curl -L --output /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
    dpkg -i /tmp/cloudflared.deb
    rm /tmp/cloudflared.deb
fi

# ========== 4. CLOUDFLARED CONFIG ==========
log "Configuring cloudflared tunnel..."
mkdir -p /etc/cloudflared

cat > /etc/cloudflared/config.yml <<CLOUDFLARED_EOF
tunnel: $CLOUDFLARED_TUNNEL_ID
credentials-file: /etc/cloudflared/$CLOUDFLARED_TUNNEL_ID.json

ingress:
  - hostname: $DOMAIN_REDIS
    service: http://localhost:8081
  - hostname: $DOMAIN_GRAPH
    service: http://localhost:80
  - service: http_status:404
CLOUDFLARED_EOF

# Check for credentials file
CREDS_FILE="/etc/cloudflared/$CLOUDFLARED_TUNNEL_ID.json"
if [ ! -f "$CREDS_FILE" ]; then
    warn "Cloudflare tunnel credentials file NOT FOUND!"
    echo ""
    echo "    Required: $CREDS_FILE"
    echo ""
    echo "    Download from Cloudflare Dashboard:"
    echo "    1. Go to: https://dash.cloudflare.com"
    echo "    2. Zero Trust → Networks → Tunnels"
    echo "    3. Click '$CLOUDFLARED_TUNNEL_NAME' → Configure"
    echo "    4. Download credentials"
    echo "    5. Save as: $CREDS_FILE"
    echo ""
    read -p "Press Enter after placing credentials file (or Ctrl+C to abort)..."
    
    if [ ! -f "$CREDS_FILE" ]; then
        error "Credentials file still missing. Aborting."
        exit 1
    fi
fi

# Install cloudflared as systemd service
cloudflared service install 2>/dev/null || true
systemctl enable --now cloudflared 2>/dev/null || true
systemctl restart cloudflared 2>/dev/null || true
sleep 2

# Verify cloudflared
if systemctl is-active --quiet cloudflared; then
    log "cloudflared service: RUNNING"
else
    warn "cloudflared service may not be running. Check: journalctl -u cloudflared -f"
fi

# ========== 5. GENERATE .ENV ==========
log "Generating .env with secure keys..."
if [ ! -f .env ]; then
    cat > .env <<EOF
# Redis (internal Docker network)
REDIS_URL=redis://redis:6379

# MCP Server
MCP_HOST=0.0.0.0
MCP_PORT=8000
MCP_TRANSPORT=sse

# Auth - generated secure keys
MCP_API_KEY=$(openssl rand -hex 32)
ADMIN_API_KEY=$(openssl rand -hex 32)
EOF
    log "Generated secure API keys"
    echo "    MCP_API_KEY=$(grep MCP_API_KEY .env | cut -d= -f2)"
    echo "    ADMIN_API_KEY=$(grep ADMIN_API_KEY .env | cut -d= -f2)"
else
    info ".env already exists, skipping generation"
fi

# ========== 6. CERTBOT DIRECTORIES ==========
mkdir -p certbot/conf certbot/www

# ========== 7. DOCKER COMPOSE DEPLOY ==========
log "Stopping existing services..."
docker compose -f "$COMPOSE_FILE" down --remove-orphans 2>/dev/null || true

log "Starting nginx for ACME challenge..."
docker compose -f "$COMPOSE_FILE" up -d nginx

log "Obtaining SSL certificates..."
for DOMAIN in "$DOMAIN_REDIS" "$DOMAIN_GRAPH"; do
    if [ ! -d "certbot/conf/live/$DOMAIN" ]; then
        info "Requesting certificate for $DOMAIN..."
        docker compose -f "$COMPOSE_FILE" run --rm certbot certonly \
            --webroot -w /var/www/certbot \
            --email "$EMAIL" \
            --agree-tos --no-eff-email \
            -d "$DOMAIN" \
            --force-renewal
    else
        info "Certificate already exists for $DOMAIN"
    fi
done

log "Restarting nginx with SSL config..."
docker compose -f "$COMPOSE_FILE" restart nginx

log "Starting all services..."
docker compose -f "$COMPOSE_FILE" up -d

log "Waiting for health checks..."
sleep 15

# ========== 8. VERIFY DEPLOYMENT ==========
echo ""
echo "========================================"
echo "  DEPLOYMENT STATUS"
echo "========================================"
docker compose -f "$COMPOSE_FILE" ps

echo ""
echo "========================================"
echo "  SERVICE HEALTH"
echo "========================================"
echo "Redis:            $(docker inspect mcp-redis --format='{{.State.Health.Status}}' 2>/dev/null || echo 'no healthcheck')"
echo "MCP Server:       $(docker inspect mcp-shared-memory --format='{{.State.Status}}' 2>/dev/null || echo 'not found')"
echo "Redis Commander:  $(docker inspect redis-commander --format='{{.State.Status}}' 2>/dev/null || echo 'not found')"
echo "Memory Graph:     $(docker inspect mcp-memory-graph --format='{{.State.Status}}' 2>/dev/null || echo 'not found')"
echo "Nginx:            $(docker inspect mcp-nginx --format='{{.State.Status}}' 2>/dev/null || echo 'not found')"
echo "Certbot:          $(docker inspect mcp-certbot --format='{{.State.Status}}' 2>/dev/null || echo 'not found')"
echo "Cloudflared:      $(systemctl is-active cloudflared 2>/dev/null || echo 'inactive')"

echo ""
echo "========================================"
echo "  ENDPOINTS"
echo "========================================"
echo -e "${GREEN}Redis Commander:${NC}  https://$DOMAIN_REDIS/"
echo -e "${GREEN}Memory Graph UI:${NC}  https://$DOMAIN_GRAPH/"
echo -e "${GREEN}MCP SSE:${NC}          https://$DOMAIN_GRAPH/sse"
echo -e "${GREEN}MCP Messages:${NC}     https://$DOMAIN_GRAPH/messages/"
echo -e "${GREEN}MCP Public API:${NC}   https://$DOMAIN_GRAPH/api/memory-graph-public"
echo -e "${GREEN}MCP Auth API:${NC}     https://$DOMAIN_GRAPH/api/memory-graph (requires x-api-key)"

echo ""
echo "========================================"
echo "  USEFUL COMMANDS"
echo "========================================"
echo "View logs:        docker compose -f $COMPOSE_FILE logs -f [service]"
echo "Restart service:  docker compose -f $COMPOSE_FILE restart [service]"
echo "Cloudflared logs: journalctl -u cloudflared -f"
echo "Check certs:      docker compose -f $COMPOSE_FILE logs certbot"
echo ""
echo -e "${GREEN}Deployment complete!${NC}"