# VPS Deployment Guide — Memory Graph on redis.nurvan.web.id

## Prerequisites

| Item | Value |
|------|-------|
| Domain | `redis.nurvan.web.id` |
| VPS IP | `103.155.224.225` |
| SSH Port | `26421` |
| SSH User | `nurvan` |
| SSH Password | `kmzwa2027sAA!` |

## DNS Setup

Point `redis.nurvan.web.id` → `103.155.224.225` before running deployment.

## Files in Repo

| File | Purpose |
|------|---------|
| `docker-compose.prod.yml` | Production compose (ports 80/443, host nginx stopped) |
| `nginx/prod.conf` | Nginx reverse proxy with SSL at `redis.nurvan.web.id` (Cloudflare) |
| `deploy_vps.sh` | Automated deployment script |
| `ui/` | Memory Graph UI (Nginx static container) |
| `certbot/conf/`, `certbot/www/` | SSL certificate storage |

## Deployment Steps (on VPS)

### 1. Connect via SSH

```bash
ssh -p 26421 nurvan@103.155.224.225
```

### 2. Navigate to project directory

```bash
cd /home/nurvan/nvafandi-shared-memory
```

### 3. Pull latest changes

```bash
git pull origin main
```

### 4. Run deployment script

```bash
chmod +x deploy_vps.sh
./deploy_vps.sh
```

### 5. Verify deployment

```bash
docker compose -f docker-compose.prod.yml ps
```

Expected output:

```
NAME                STATUS                         PORTS
mcp-redis           Up (healthy)                   6379/tcp
mcp-shared-memory   Up                             8000/tcp
mcp-memory-graph    Up                             80/tcp, 8080/tcp
mcp-nginx           Up                             0.0.0.0:8080->80/tcp, 0.0.0.0:8443->443/tcp
mcp-certbot         Up                             80/tcp, 443/tcp
```

## Access Points

| Service | URL | Status |
|---------|-----|--------|
| **Memory Graph UI** | `https://redis.nurvan.web.id/` | 200 ✓ |
| MCP Server (SSE) | `https://redis.nurvan.web.id/sse` | 200 ✓ |
| MCP Messages | `https://redis.nurvan.web.id/messages/` | 405 (POST-only) ✓ |
| Health Check | `https://redis.nurvan.web.id/health` | 200 ✓ |

## Deployment Verified (2026-12-02)

All 5 containers running on VPS `103.155.224.225`:

| Container | Status |
|-----------|--------|
| mcp-redis | Up (healthy) |
| mcp-shared-memory | Up |
| mcp-memory-graph | Up |
| mcp-nginx | Up (80→80, 443→443) |
| mcp-certbot | Up |

SSL certificate obtained from Let's Encrypt, expires 2027-03-02.
Redis Commander takedown complete (no matching containers).
Host nginx stopped to free ports 80/443 for Docker nginx.
Cloudflare proxies HTTPS (port 443) to VPS.

## Important: Memory Graph Internal Port

The `ui/Dockerfile` declares `EXPOSE 8080` and `nginx.conf` declares `listen 8080`, but the `nginx:alpine` entrypoint script (`10-listen-on-ipv6-by-default.sh`) overrides this to **listen 80** at runtime. The reverse proxy in `nginx/prod.conf` therefore targets `mcp-memory-graph:80` (not 8080).

## What the Deployment Does

1. **Takes down Redis Commander** (`rediscommander/redis-commander` containers) — as requested
2. **Generates `.env`** with secure random `MCP_API_KEY` and `ADMIN_API_KEY`
3. **Obtains SSL certificate** via Certbot (Let's Encrypt) for `redis.nurvan.web.id`
4. **Starts all services**: Redis → MCP Server → Memory Graph UI → Nginx → Certbot
5. **Routes HTTPS traffic**: Nginx proxies `/sse` and `/messages/` to MCP server, all other routes to Memory Graph UI

## Port Conflict Note

Host nginx on VPS was using ports 80/443. **Host nginx stopped** (`sudo systemctl stop nginx`) to free ports for Docker nginx. Docker Nginx now uses **80→80** and **443→443**. Access via `https://redis.nurvan.web.id/` (standard port 443, Cloudflare proxied).

## Manual SSH Deployment (if script fails)

```bash
ssh -p 26421 nurvan@103.155.224.225 << 'EOF'
cd /home/nurvan/nvafandi-shared-memory
git pull origin main
docker compose -f docker-compose.prod.yml down --remove-orphans
docker rm -f temp-nginx 2>/dev/null || true
mkdir -p certbot/conf certbot/www

# Temp nginx for ACME challenge
cat > nginx/temp.conf << 'NGINXEOF'
server {
    listen 80;
    server_name redis.nurvan.web.id;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 200 "OK"; add_header Content-Type text/plain; }
}
NGINXEOF

docker run -d --name temp-nginx -p 80:80 \
  -v $(pwd)/nginx/temp.conf:/etc/nginx/conf.d/default.conf:ro \
  -v $(pwd)/certbot/www:/var/www/certbot:ro \
  nginx:alpine

sleep 5

# Get SSL cert
if [ ! -d certbot/conf/live/redis.nurvan.web.id ]; then
  docker compose -f docker-compose.prod.yml run --rm certbot certonly \
    --webroot -w /var/www/certbot \
    --email admin@nurvan.web.id --agree-tos --no-eff-email \
    -d redis.nurvan.web.id --force-renewal
fi

docker rm -f temp-nginx 2>/dev/null || true

# Start all services
docker compose -f docker-compose.prod.yml up -d

echo "Done. Access: https://redis.nurvan.web.id:8443/"
EOF
```

## Logs & Troubleshooting

```bash
# View all logs
docker compose -f docker-compose.prod.yml logs -f

# View specific service logs
docker compose -f docker-compose.prod.yml logs -f mcp-nginx
docker compose -f docker-compose.prod.yml logs -f mcp-shared-memory
docker compose -f docker-compose.prod.yml logs -f mcp-memory-graph

# Restart services
docker compose -f docker-compose.prod.yml restart

# Stop services
docker compose -f docker-compose.prod.yml down
```

## Redis Commander Takedown

Any `redis-ui` / `rediscommander` containers are stopped and removed during deployment. Verify:

```bash
docker ps --filter "ancestor=rediscommander/redis-commander"
# Should return empty
```
