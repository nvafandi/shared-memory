# VPS Deployment Guide — Dual Domain: Redis Commander + Memory Graph UI

## Prerequisites

| Item | Value |
|------|-------|
| Domains | `redis.nurvan.web.id`, `graph.nurvan.web.id` |
| VPS IP | `103.155.224.225` |
| SSH Port | `26421` |
| SSH User | `nurvan` |
| SSH Password | `kmzwa2027sAA!` |

## DNS Setup

Point both domains to VPS IP (DNS-only, no Cloudflare proxy for Let's Encrypt):
- `redis.nurvan.web.id` → `103.155.224.225` (A record, DNS-only)
- `graph.nurvan.web.id` → `103.155.224.225` (A record, DNS-only)

**After SSL certs obtained**, you CAN enable Cloudflare proxy (orange cloud) for both.

## Files in Repo

| File | Purpose |
|------|---------|
| `docker-compose.prod.yml` | Production compose with all 6 services (ports 80/443 on host) |
| `nginx/prod.conf` | Dual-domain nginx config with SSL, CSP, and ACME challenge support |
| `deploy_vps_standalone.sh` | Automated standalone deployment script |
| `ui/` | Memory Graph UI (Nginx static container) |
| `certbot/conf/`, `certbot/www/` | SSL certificate storage (both domains share one cert) |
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
git pull origin feature/redis-ui-v2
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
  -d redis.nurvan.web.id -d graph.nurvan.web.id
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
| **Redis Commander** | `https://redis.nurvan.web.id/` | 200 ✓ |
| **Memory Graph UI** | `https://graph.nurvan.web.id/` | 200 ✓ |
| **MCP SSE** | `https://graph.nurvan.web.id/sse` | 200 ✓ (streaming) |
| **MCP Messages** | `https://graph.nurvan.web.id/messages/` | 200/400 ✓ |
| **MCP Health** | `https://graph.nurvan.web.id/health` | 200 ✓ |
| **MCP Metrics** | `https://graph.nurvan.web.id/metrics` | 200 ✓ |
| **Public API** | `https://graph.nurvan.web.id/api/memory-graph-public` | 404* |

*Note: Public API endpoint needs FastMCP routing fix. Core MCP protocol works via SSE/Messages.*

## Deployment Verified (2026-12-04)

All 6 containers running on VPS `103.155.224.225`:

| Container | Status |
|-----------|--------|
| mcp-redis | Up (healthy) |
| mcp-shared-memory | Up |
| redis-commander | Up (healthy) |
| mcp-memory-graph | Up |
| mcp-nginx | Up (80→80, 443→443) |
| mcp-certbot | Up |

- SSL certificate: **Single cert for both domains** (SANs: `redis.nurvan.web.id`, `graph.nurvan.web.id`)
- Certificate valid until: **2027-03-04**
- Redis Commander: **Working** (fixed port mapping + CSP headers)
- Memory Graph UI: **Working**
- MCP SSE/Protocol: **Working**
- Auto-renewal: Certbot runs every 12 hours

## Architecture

```
Browser (HTTPS) 
    │
    ▼
Nginx Reverse Proxy (ports 80/443) 
    │
    ├── redis.nurvan.web.id → Redis Commander (port 8081)
    │
    └── graph.nurvan.web.id → Memory Graph UI (port 8080)
                              → MCP Server (port 8000)
                                    ├── /sse (SSE transport)
                                    ├── /messages/ (MCP messages)
                                    ├── /health, /metrics
                                    └── /api/ (JSON API)
    │
    └──► Redis (port 6379, internal)
```

## Important: Service Port Mapping

| Service | Internal Port | Nginx Proxy Target |
|---------|--------------|-------------------|
| Redis Commander | 8081 | `http://redis-commander:8081` |
| Memory Graph UI | 8080 (nginx listens on 80) | `http://mcp-memory-graph:80` |
| MCP Server | 8000 | `http://mcp-shared-memory:8000` |
| Redis | 6379 | Internal only |

**Note**: The `ui/Dockerfile` uses `nginx:alpine` which overrides EXPOSE 8080 to listen on 80 at runtime. The nginx reverse proxy targets `mcp-memory-graph:80` (not 8080).

## What the Deployment Does

1. **Starts Redis Commander** (`rediscommander/redis-commander`) — **now included and working**
2. **Generates `.env`** with secure random `MCP_API_KEY` and `ADMIN_API_KEY`
3. **Obtains SSL certificate** via Certbot (Let's Encrypt) for both domains
4. **Starts all services**: Redis → MCP Server → Redis Commander → Memory Graph UI → Nginx → Certbot
5. **Routes HTTPS traffic**: 
   - `redis.nurvan.web.id` → Redis Commander
   - `graph.nurvan.web.id` → Memory Graph UI + MCP endpoints
6. **Auto-renews SSL** every 12 hours via certbot container

## Manual SSH Deployment (if script fails)

```bash
ssh -p 26421 nurvan@103.155.224.225 << 'EOF'
cd /opt/shared-memory
git pull origin feature/redis-ui-v2
docker compose -f docker-compose.prod.yml down --remove-orphans
docker rm -f temp-nginx 2>/dev/null || true
mkdir -p certbot/conf certbot/www

# Temp nginx for ACME challenge
cat > nginx/temp.conf << 'NGINXEOF'
server {
    listen 80;
    server_name redis.nurvan.web.id graph.nurvan.web.id;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 200 "OK"; add_header Content-Type text/plain; }
}
NGINXEOF

docker run -d --name temp-nginx -p 80:80 \
  -v $(pwd)/nginx/temp.conf:/etc/nginx/conf.d/default.conf:ro \
  -v $(pwd)/certbot/www:/var/www/certbot:ro \
  nginx:alpine

sleep 5

# Get SSL cert for both domains
if [ ! -d certbot/conf/live/redis.nurvan.web.id ]; then
  docker compose -f docker-compose.prod.yml run --rm certbot certonly \
    --webroot -w /var/www/certbot \
    --email admin@nurvan.web.id --agree-tos --no-eff-email \
    -d redis.nurvan.web.id -d graph.nurvan.web.id --force-renewal
fi

docker rm -f temp-nginx 2>/dev/null || true

# Start all services
docker compose -f docker-compose.prod.yml up -d

echo "Done. Access:"
echo "  https://redis.nurvan.web.id/  (Redis Commander)"
echo "  https://graph.nurvan.web.id/  (Memory Graph + MCP)"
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

## Redis Commander — Fixed Issues

**Problem (fixed):**
1. Port mapping missing → Added `ports: - "8081:8081"` in docker-compose.prod.yml
2. CSP blocking inline scripts/eval → Added `unsafe-eval` and `unsafe-inline` to CSP for Redis Commander domain

**Verification:**
```bash
# Check Redis Commander port mapping
docker ps --filter name=redis-commander --format '{{.Ports}}'
# Should show: 0.0.0.0:8081->8081/tcp

# Check data in Redis
docker exec mcp-redis redis-cli keys '*'
# Should show: session:*, test:*, etc.

# Test external access
curl -k https://127.0.0.1/ -H 'Host: redis.nurvan.web.id' | head -20
```

## CI/CD Pipeline (GitHub Actions)

Workflow: `.github/workflows/ci-cd.yml`

Stages:
1. **Test** - Run unit tests
2. **Build** - Build Docker images, push to GHCR
3. **Deploy** - SSH to VPS, pull images, deploy via docker-compose
4. **Verify** - Health checks on both domains
5. **Notify** - Deployment status

Required GitHub Secrets:
- `VPS_SSH_KEY` - Private SSH key (ed25519, no passphrase)
- `VPS_HOST` - `103.155.224.225`
- `VPS_USER` - `nurvan`
- `VPS_PORT` - `26421`

## MCP Usage Examples

### Connect via SSE (from client)
```bash
# Get SSE endpoint and session ID
curl -k https://graph.nurvan.web.id/sse

# Returns: event: endpoint / data: /messages/?session_id=<uuid>

# Initialize session
curl -k https://graph.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'

# Call tools (commit_session, get_session, set_key, get_key, etc.)
curl -k https://graph.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"commit_session","arguments":{"sessionId":"my-session","agentId":"my-agent","taskSummary":"Task done","outcome":"success"}}}'
```

### Direct Redis Access (for debugging)
```bash
# On VPS
docker exec mcp-redis redis-cli keys 'session:*'
docker exec mcp-redis redis-cli get session:my-session
```

## Key Changes in This Version

1. **Dual-domain routing**: `redis.nurvan.web.id` + `graph.nurvan.web.id`
2. **Redis Commander included** (was removed in previous version)
3. **Single SSL certificate** with both domains as SANs
4. **CSP headers fixed** for Redis Commander (`unsafe-eval` + `unsafe-inline`)
5. **Port mapping fixed** for redis-commander service
6. **Standalone deploy script** (`deploy_vps_standalone.sh`) for CI/CD
7. **CI/CD workflow** updated for direct HTTPS deployment