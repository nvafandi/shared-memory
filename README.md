# Memory Graph Deployment Guide

## Overview
The Memory Graph UI provides a real-time visualization of the shared-memory state in the dev-team project. It shows:
- Sessions and their pipeline stages
- Agent connections to each stage
- Decision and best practice nodes
- Real-time highlighting of recently updated nodes

## Deployment Options

### Option 1: Docker Compose (Recommended for Development)
```bash
cd C:\Users\nurvan\Documents\project\nvafandi\shared-memory
docker-compose up -d
```

### Option 2: Production Deployment (VPS) - Dual Domain HTTPS
For production deployment on VPS with dual-domain routing:

| Domain | Service | Description |
|--------|---------|-------------|
| `redis.nurvan.web.id` | Redis Commander | Redis database management UI |
| `graph.nurvan.web.id` | Memory Graph UI + MCP | Memory visualization + MCP SSE/API endpoints |

## Production Deployment (VPS)

### Prerequisites
- VPS: `103.155.224.225` (SSH port `26421`, user `nurvan`)
- DNS: A records for `redis.nurvan.web.id` and `graph.nurvan.web.id` → VPS IP
- Ports 80/443 open on VPS firewall
- Domain DNS managed by Cloudflare (DNS-only mode, not proxied for Let's Encrypt)

### Quick Deploy (Automated)
```bash
# On VPS
cd /opt/shared-memory
git pull origin feature/redis-ui-v2
chmod +x deploy_vps_standalone.sh
./deploy_vps_standalone.sh
```

### Manual Deployment Steps

1. **Connect via SSH**
   ```bash
   ssh -p 26421 nurvan@103.155.224.225
   cd /opt/shared-memory
   ```

2. **Pull latest changes**
   ```bash
   git pull origin feature/redis-ui-v2
   ```

3. **Deploy with Docker Compose**
   ```bash
   docker compose -f docker-compose.prod.yml down --remove-orphans
   docker compose -f docker-compose.prod.yml up -d
   ```

4. **Verify SSL certificates** (first time only)
   ```bash
   docker compose -f docker-compose.prod.yml run --rm certbot certonly \
     --webroot -w /var/www/certbot \
     --email admin@nurvan.web.id --agree-tos --no-eff-email \
     -d redis.nurvan.web.id -d graph.nurvan.web.id
   ```

5. **Restart nginx to load SSL config**
   ```bash
   docker compose -f docker-compose.prod.yml restart nginx
   ```

## Access Points (Production)

| Service | URL | Description |
|---------|-----|-------------|
| **Redis Commander** | `https://redis.nurvan.web.id` | Redis database management UI |
| **Memory Graph UI** | `https://graph.nurvan.web.id` | Memory visualization dashboard |
| **MCP SSE** | `https://graph.nurvan.web.id/sse` | Server-Sent Events endpoint for MCP |
| **MCP Messages** | `https://graph.nurvan.web.id/messages/` | POST endpoint for MCP messages |
| **MCP Health** | `https://graph.nurvan.web.id/health` | Health check endpoint |
| **MCP Metrics** | `https://graph.nurvan.web.id/metrics` | Prometheus metrics |
| **Public API** | `https://graph.nurvan.web.id/api/memory-graph-public` | Public read-only memory graph API |

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Cloudflare DNS                           │
│  redis.nurvan.web.id ──┐          ┌── graph.nurvan.web.id       │
└────────────────────────┘          └──────────────────────────────┘
         │                              │
         ▼                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    VPS: 103.155.224.225                         │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │                   Nginx (ports 80/443)                    │  │
│  │  ┌─────────────────────┐    ┌─────────────────────────┐  │  │
│  │  │ redis.nurvan.web.id │    │ graph.nurvan.web.id     │  │  │
│  │  │     (SSL + CSP)     │    │       (SSL)             │  │  │
│  │  └──────────┬──────────┘    └───────────┬─────────────┘  │  │
│  └─────────────┼───────────────────────────┼────────────────┘  │
│                │                           │                   │
│        ┌───────▼───────┐           ┌───────▼───────┐          │
│        │Redis Commander│           │Memory Graph UI│          │
│        │   (port 8081) │           │   (port 8080) │          │
│        └───────────────┘           └───────┬───────┘          │
│                                            │                  │
│                                    ┌───────▼───────┐          │
│                                    │  MCP Server   │          │
│                                    │  (port 8000)  │          │
│                                    │  - SSE        │          │
│                                    │  - Messages   │          │
│                                    │  - API        │          │
│                                    └───────┬───────┘          │
│                                            │                  │
│                                    ┌───────▼───────┐          │
│                                    │    Redis      │          │
│                                    │  (port 6379)  │          │
│                                    └───────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```

## Services Running on VPS

| Container | Ports | Purpose |
|-----------|-------|---------|
| `mcp-redis` | 6379 (internal) | Redis database |
| `mcp-shared-memory` | 8000 (internal) | MCP Server (SSE, API, Messages) |
| `redis-commander` | 8081 (internal) | Redis Commander UI |
| `mcp-memory-graph` | 8080 (internal) | Memory Graph UI |
| `mcp-nginx` | 80, 443 (host) | Reverse proxy + SSL termination |
| `mcp-certbot` | 80, 443 (internal) | SSL certificate auto-renewal |

## Key Features

- **Real-time visualization** of shared-memory state
- **Node highlighting**: Recently updated nodes have a pulsing red border
- **Search & filter**: Find nodes by ID, label, or key pattern
- **Detailed view**: Click any node to see key pattern, writer/readers, TTL, last updated, and sample data
- **Export**: Download graph as JSON for external analysis
- **Redis Commander**: Full Redis database management (keys, values, TTL, types)
- **MCP Protocol**: Full SSE transport with session management

## CI/CD Pipeline

GitHub Actions workflow (`.github/workflows/ci-cd.yml`) handles:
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

## Important Notes

1. **SSL Certificates**: Single certificate covers both domains (SAN: `redis.nurvan.web.id`, `graph.nurvan.web.id`)
2. **Auto-Renewal**: Certbot container runs continuously, renews every 12 hours
3. **Network Security**: All services on isolated Docker network `mcp-net`
4. **Resource Limits**: Redis has 256MB maxmemory with LRU eviction
5. **CSP Headers**: Redis Commander requires `unsafe-eval` and `unsafe-inline` for ejs.min.js
6. **Redis Commander**: Now fully functional with data loading (was previously "Loading...")

## Troubleshooting

### Check service status
```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f <service-name>
```

### Verify SSL certificates
```bash
docker exec mcp-certbot certbot certificates
```

### Test endpoints
```bash
curl -k https://127.0.0.1/ -H 'Host: redis.nurvan.web.id' | head -20
curl -k https://127.0.0.1/ -H 'Host: graph.nurvan.web.id' | head -20
curl -k https://127.0.0.1/health -H 'Host: graph.nurvan.web.id'
curl -k https://127.0.0.1/sse -H 'Host: graph.nurvan.web.id' --max-time 5
```

### Redis Commander not loading data
- Wait for JavaScript to load (initial HTML shows "Loading...")
- Check browser console for CSP errors
- Verify Redis connection: `docker logs redis-commander`

## Deploy Order (Critical)

1. Start Redis (`mcp-redis`)
2. Start MCP Server (`mcp-shared-memory`) - depends on Redis healthy
3. Start Redis Commander (`redis-commander`) - depends on Redis
4. Start Memory Graph UI (`mcp-memory-graph`)
5. Start Nginx (`mcp-nginx`) - depends on all upstream services
6. Start Certbot (`mcp-certbot`) - for SSL auto-renewal