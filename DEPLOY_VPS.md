# VPS Deployment Guide — Three Domain Architecture

## Prerequisites

| Item | Value |
|------|-------|
| Domains | `memory.nurvan.web.id`, `redis.nurvan.web.id`, `graph.nurvan.web.id` |
| VPS IP | `103.155.224.225` |
| SSH Port | `26421` |
| SSH User | `nurvan` |
| SSH Password | `kmzwa2027sAA!` |

## DNS Setup

Point all three domains to VPS IP (DNS-only, no Cloudflare proxy for Let's Encrypt):
- `memory.nurvan.web.id` → `103.155.224.225` (A record, DNS-only)
- `redis.nurvan.web.id` → `103.155.224.225` (A record, DNS-only)
- `graph.nurvan.web.id` → `103.155.224.225` (A record, DNS-only)

**After SSL certs obtained**, you CAN enable Cloudflare proxy (orange cloud) for all three.

## Files in Repo

| File | Purpose |
|------|---------|
| `docker-compose.prod.yml` | Production compose with all 6 services (ports 80/443 on host) |
| `nginx/prod.conf` | Three-domain nginx config with SSL, CSP, and ACME challenge support |
| `deploy_vps_standalone.sh` | Automated standalone deployment script |
| `ui/` | Memory Graph UI (Nginx static container) |
| `certbot/conf/`, `certbot/www/` | SSL certificate storage (all domains share one cert) |
| `.github/workflows/ci-cd.yml` | GitHub Actions CI/CD pipeline |

## Deployment Steps (on VPS)

### 1. Connect via SSH

```bash
ssh -p 26421 nurvan@103.155.224.225
```

### 2. Navigate to project directory

```bash
cd /opt/shared-memory
```

### 3. Pull latest changes

```bash
git pull origin main
```

### 4. Run deployment script

```bash
chmod +x deploy_vps_standalone.sh
./deploy_vps_standalone.sh
```

**Or manual docker-compose:**
```bash
docker compose -f docker-compose.prod.yml down --remove-orphans
docker compose -f docker-compose.prod.yml up -d
```

### 5. Verify SSL certificates (first time only)

```bash
docker compose -f docker-compose.prod.yml run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  --email admin@nurvan.web.id --agree-tos --no-eff-email \
  -d memory.nurvan.web.id -d redis.nurvan.web.id -d graph.nurvan.web.id --force-renewal
```

### 6. Restart nginx to load SSL config

```bash
docker compose -f docker-compose.prod.yml restart nginx
```

### 7. Verify deployment

```bash
docker compose -f docker-compose.prod.yml ps
```

Expected output:
```
NAME                STATUS                         PORTS
mcp-redis           Up (healthy)                   6379/tcp
mcp-shared-memory   Up                             8000/tcp
redis-commander     Up (healthy)                   8081/tcp
mcp-memory-graph    Up                             80/tcp, 8080/tcp
mcp-nginx           Up                             0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp
mcp-certbot         Up                             80/tcp, 443/tcp
```

## Access Points (Verified Working)

| Service | URL | Status |
|---------|-----|--------|
| **MCP SSE** | `https://memory.nurvan.web.id/sse` | 200 ✓ (streaming) |
| **MCP Messages** | `https://memory.nurvan.web.id/messages/` | 200/400 ✓ |
| **MCP Health** | `https://memory.nurvan.web.id/health` | 200 ✓ |
| **MCP Metrics** | `https://memory.nurvan.web.id/metrics` | 200 ✓ |
| **MCP API** | `https://memory.nurvan.web.id/api/` | 401 ✓ (requires auth) |
| **Redis Commander** | `https://redis.nurvan.web.id/` | 200 ✓ |
| **Memory Graph UI** | `https://graph.nurvan.web.id/` | 200 ✓ |

## Architecture

```
Browser (HTTPS) 
    │
    ▼
Nginx Reverse Proxy (ports 80/443) 
    │
    ├── memory.nurvan.web.id → MCP Server (port 8000)
    │       ├── /sse (SSE transport)
    │       ├── /messages/ (MCP messages)
    │       ├── /health, /metrics
    │       └── /api/ (JSON API)
    │
    ├── redis.nurvan.web.id → Redis Commander (port 8081)
    │
    └── graph.nurvan.web.id → Memory Graph UI (port 8080)
    │
    └──► Redis (port 6379, internal)
```

## Service Port Mapping

| Service | Internal Port | Nginx Proxy Target |
|---------|--------------|-------------------|
| MCP Server | 8000 | `http://mcp-shared-memory:8000` |
| Redis Commander | 8081 | `http://redis-commander:8081` |
| Memory Graph UI | 8080 (nginx:80) | `http://mcp-memory-graph:80` |
| Redis | 6379 | Internal only |

## What the Deployment Does

1. **Starts MCP Server** — Transaction/data layer at `memory.nurvan.web.id`
2. **Starts Redis Commander** — Database UI at `redis.nurvan.web.id`
3. **Starts Memory Graph UI** — Visualization at `graph.nurvan.web.id`
4. **Generates `.env`** with secure random `MCP_API_KEY` and `ADMIN_API_KEY`
5. **Obtains SSL certificate** via Certbot (Let's Encrypt) for all three domains
6. **Routes HTTPS traffic** to appropriate services
7. **Auto-renews SSL** every 12 hours via certbot container

## Manual SSH Deployment (if script fails)

```bash
ssh -p 26421 nurvan@103.155.224.225 << 'EOF'
cd /opt/shared-memory
git pull origin main
docker compose -f docker-compose.prod.yml down --remove-orphans
docker rm -f temp-nginx 2>/dev/null || true
mkdir -p certbot/conf certbot/www

# Temp nginx for ACME challenge
cat > nginx/temp.conf << 'NGINXEOF'
server {
    listen 80;
    server_name memory.nurvan.web.id redis.nurvan.web.id graph.nurvan.web.id;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 200 "OK"; add_header Content-Type text/plain; }
}
NGINXEOF

docker run -d --name temp-nginx -p 80:80 \
  -v $(pwd)/nginx/temp.conf:/etc/nginx/conf.d/default.conf:ro \
  -v $(pwd)/certbot/www:/var/www/certbot:ro \
  nginx:alpine

sleep 5

# Get SSL cert for all three domains
if [ ! -d certbot/conf/live/redis.nurvan.web.id ]; then
  docker compose -f docker-compose.prod.yml run --rm certbot certonly \
    --webroot -w /var/www/certbot \
    --email admin@nurvan.web.id --agree-tos --no-eff-email \
    -d memory.nurvan.web.id -d redis.nurvan.web.id -d graph.nurvan.web.id --force-renewal
fi

docker rm -f temp-nginx 2>/dev/null || true

# Start all services
docker compose -f docker-compose.prod.yml up -d

echo "Done. Access:"
echo "  https://memory.nurvan.web.id/   (MCP Server - SSE, API)"
echo "  https://redis.nurvan.web.id/    (Redis Commander)"
echo "  https://graph.nurvan.web.id/    (Memory Graph UI)"
EOF
```

## Logs & Troubleshooting

```bash
# View all logs
docker compose -f docker-compose.prod.yml logs -f

# View specific service logs
docker compose -f docker-compose.prod.yml logs -f mcp-nginx
docker compose -f docker-compose.prod.yml logs -f mcp-shared-memory
docker compose -f docker-compose.prod.yml logs -f redis-commander
docker compose -f docker-compose.prod.yml logs -f mcp-memory-graph

# Restart services
docker compose -f docker-compose.prod.yml restart

# Stop services
docker compose -f docker-compose.prod.yml down

# Check SSL certificates
docker exec mcp-certbot certbot certificates
```

## API Keys (Production)

**MCP API Key** (for authenticated API calls):
```
INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI=
```

**Admin API Key** (for admin endpoints):
```
jQb1PT1c1EVgLk5NV4xSEDVcVaiP+iqDbOZ26xaKR4w=
```

### Usage

```bash
# Health check (no auth)
curl -k https://memory.nurvan.web.id/health

# Get full memory graph (requires API key)
curl -k https://memory.nurvan.web.id/api/memory \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="

# Admin endpoint
curl -k https://memory.nurvan.web.id/api/memory/admin/keys \
  -H "x-admin-key: jQb1PT1c1EVgLk5NV4xSEDVcVaiP+iqDbOZ26xaKR4w="
```

## MCP Client Configuration

```json
{
  "mcpServers": {
    "shared-memory": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://memory.nurvan.web.id/sse"
      ]
    }
  }
}
```

## Key Changes in This Version

1. **Three-domain architecture**: `memory.nurvan.web.id` + `redis.nurvan.web.id` + `graph.nurvan.web.id`
2. **MCP Server isolated** on `memory.nurvan.web.id` (transaction layer)
3. **Redis Commander** on `redis.nurvan.web.id` (database UI only)
4. **Memory Graph UI** on `graph.nurvan.web.id` (visualization only)
5. **Single SSL certificate** with all three domains as SANs
6. **Standalone deploy script** (`deploy_vps_standalone.sh`) for CI/CD
7. **CI/CD workflow** updated for direct HTTPS deployment