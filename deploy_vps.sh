#!/bin/bash
# Deploy shared-memory + memory-graph to VPS with HTTPS
# Domain: redis.nurvan.web.id

set -euo pipefail

DOMAIN="redis.nurvan.web.id"
PROJECT_DIR="/opt/shared-memory"
COMPOSE_FILE="docker-compose.prod.yml"

echo "=== Deploying shared-memory to VPS ==="
echo "Domain: $DOMAIN"
echo "Project dir: $PROJECT_DIR"

# 1. Create project directory and copy files
echo "--- Setting up project directory ---"
sudo mkdir -p "$PROJECT_DIR"
sudo cp -r . "$PROJECT_DIR/"
cd "$PROJECT_DIR"

# 2. Generate .env if not exists
if [ ! -f .env ]; then
    echo "--- Generating .env with secure keys ---"
    cat > .env <<EOF
# Redis (internal Docker network)
REDIS_URL=redis://redis:6379

# MCP Server
MCP_HOST=0.0.0.0
MCP_PORT=8000
MCP_TRANSPORT=sse

# Auth - generate secure keys
MCP_API_KEY=$(openssl rand -hex 32)
ADMIN_API_KEY=$(openssl rand -hex 32)
EOF
    echo ".env created with random API keys"
fi

# 3. Stop any existing Redis Commander containers
echo "--- Taking down Redis Commander (if running) ---"
docker ps --filter "ancestor=rediscommander/redis-commander" -q | xargs -r docker stop
docker ps --filter "ancestor=rediscommander/redis-commander" -q | xargs -r docker rm
docker network disconnect mcp-net $(docker ps --filter "name=redis-commander" -q) 2>/dev/null || true

# 4. Stop existing services gracefully
echo "--- Stopping existing services ---"
docker compose -f "$COMPOSE_FILE" down --remove-orphans 2>/dev/null || true

# 5. Ensure certbot directories exist
mkdir -p certbot/conf certbot/www

# 6. Start nginx first to serve ACME challenge
echo "--- Starting nginx for ACME challenge ---"
docker compose -f "$COMPOSE_FILE" up -d nginx

# 7. Get SSL certificate (first time only)
if [ ! -d "certbot/conf/live/$DOMAIN" ]; then
    echo "--- Obtaining SSL certificate for $DOMAIN ---"
    docker compose -f "$COMPOSE_FILE" run --rm certbot certonly \
        --webroot -w /var/www/certbot \
        --email admin@nurvan.web.id \
        --agree-tos --no-eff-email \
        -d "$DOMAIN" \
        --force-renewal
else
    echo "--- SSL certificate already exists ---"
fi

# 8. Restart nginx with full config (SSL)
echo "--- Restarting nginx with SSL config ---"
docker compose -f "$COMPOSE_FILE" restart nginx

# 9. Start all services
echo "--- Starting all services ---"
docker compose -f "$COMPOSE_FILE" up -d

# 10. Wait for health checks
echo "--- Waiting for services to be healthy ---"
sleep 10

# 11. Verify deployment
echo "--- Verifying deployment ---"
docker compose -f "$COMPOSE_FILE" ps

echo ""
echo "=== Deployment Complete ==="
echo "Memory Graph UI: https://$DOMAIN/"
echo "MCP Server (SSE): https://$DOMAIN/sse"
echo "MCP Messages: https://$DOMAIN/messages/"
echo ""
echo "Check logs: docker compose -f $COMPOSE_FILE logs -f"
echo "Check cert renewal: docker compose -f $COMPOSE_FILE logs certbot"