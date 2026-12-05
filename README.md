# Shared Memory MCP — Production Deployment

## Overview

**Shared Memory MCP** is a persistent memory layer for AI agents with:
- **MCP Server** (transaction/data layer) — SSE, Messages, REST API
- **Redis Commander** (database UI) — Visual Redis management
- **Memory Graph UI** (visualization) — Interactive graph of shared-memory state

---

## Architecture: Three Domains, Three Purposes

| Domain | Service | Purpose |
|--------|---------|---------|
| **`memory.nurvan.web.id`** | **MCP Server** | Transaction/data layer - SSE, Messages, API, Health, Metrics |
| **`redis.nurvan.web.id`** | **Redis Commander** | Visual UI for Redis database management |
| **`graph.nurvan.web.id`** | **Memory Graph UI** | Visualization of shared-memory state |

```
┌─────────────────────────────────────────────────────────────────────┐
│                         VPS: 103.155.224.225                         │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │                    Nginx Reverse Proxy                       │   │
│  │  ┌────────────────┐  ┌────────────────┐  ┌──────────────┐  │   │
│  │  │ memory.nurvan. │  │ redis.nurvan.  │  │ graph.nurvan.│  │   │
│  │  │ web.id         │  │ web.id         │  │ web.id       │  │   │
│  │  │ (MCP Server)   │  │ (Redis UI)     │  │ (Graph UI)   │  │   │
│  │  └───────┬────────┘  └───────┬────────┘  └──────┬───────┘  │   │
│  └──────────┼──────────────────┼───────────────────┼──────────┘   │
│             │                  │                   │              │
│     ┌───────▼───────┐  ┌───────▼───────┐  ┌────────▼────────┐    │
│     │  MCP Server   │  │Redis Commander│  │ Memory Graph UI │    │
│     │  (port 8000)  │  │  (port 8081)  │  │  (port 8080)    │    │
│     └───────┬───────┘  └───────┬───────┘  └────────┬────────┘    │
│             │                  │                   │              │
│             └──────────────────┼───────────────────┘              │
│                                ▼                                  │
│                       ┌────────────────┐                          │
│                       │    Redis       │                          │
│                       │  (port 6379)   │                          │
│                       └────────────────┘                          │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Quick Start

### Production Deployment (VPS)

```bash
# On VPS
cd /opt/shared-memory
git pull origin main
chmod +x deploy_vps_standalone.sh
./deploy_vps_standalone.sh
```

### Local Development

```bash
docker-compose up -d
# MCP Server: http://localhost:8000
# Redis Commander: http://localhost:8081
# Memory Graph UI: http://localhost:8082
```

---

## Access Points (Production)

| Service | URL | Description |
|---------|-----|-------------|
| **MCP SSE** | `https://memory.nurvan.web.id/sse` | Server-Sent Events endpoint |
| **MCP Messages** | `https://memory.nurvan.web.id/messages/` | POST endpoint for MCP messages |
| **MCP Health** | `https://memory.nurvan.web.id/health` | Health check |
| **MCP Metrics** | `https://memory.nurvan.web.id/metrics` | Prometheus metrics |
| **MCP API** | `https://memory.nurvan.web.id/api/` | REST API (requires `x-api-key`) |
| **Redis Commander** | `https://redis.nurvan.web.id` | Redis database management UI |
| **Memory Graph UI** | `https://graph.nurvan.web.id` | Memory visualization dashboard |

---

## API Keys (Production)

> **⚠️ Store securely. Rotate periodically.**

### MCP API Key (for authenticated API calls)
```
INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI=
```

### Admin API Key (for admin endpoints)
```
jQb1PT1c1EVgLk5NV4xSEDVcVaiP+iqDbOZ26xaKR4w=
```

---

## MCP Client Configuration

### Using `mcp-remote` (Recommended)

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

### Available MCP Tools

| Tool | Description |
|------|-------------|
| `commit_session` | Store session record |
| `get_session` | Retrieve session by ID |
| `list_sessions` | List all sessions |
| `set_key` | Store key-value pair |
| `get_key` | Retrieve value by key |
| `del_key` | Delete key |
| `health` | Health check |
| `stats` | Redis statistics |
| `keys` | List all keys |
| `flush` | Flush database |
| `export` | Export all data |
| `import` | Import data |

---

## REST API Usage

```bash
# Health check (no auth)
curl -k https://memory.nurvan.web.id/health

# Get full memory graph (requires API key)
curl -k https://memory.nurvan.web.id/api/memory \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="

# Get specific key
curl -k https://memory.nurvan.web.id/api/memory/keys/session:my-session \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="
```

---

## Services Running on VPS

| Container | Ports | Purpose |
|-----------|-------|---------|
| `mcp-redis` | 6379 (internal) | Redis database |
| `mcp-shared-memory` | 8000 (internal) | MCP Server (SSE, API, Messages) |
| `redis-commander` | 8081 (internal) | Redis Commander UI |
| `mcp-memory-graph` | 8080 (internal) | Memory Graph UI |
| `mcp-nginx` | 80, 443 (host) | Reverse proxy + SSL termination |
| `mcp-certbot` | 80, 443 (internal) | SSL certificate auto-renewal |

---

## SSL Certificates

- **Single certificate** with 3 SANs: `memory.nurvan.web.id`, `redis.nurvan.web.id`, `graph.nurvan.web.id`
- **Valid until**: 2027-03-04
- **Auto-renewal**: Certbot runs every 12 hours

---

## Documentation

- [Usage Guide](docs/SHARED_MEMORY_USAGE.md) — Complete usage instructions
- [VPS Deployment](DEPLOY_VPS.md) — Detailed deployment steps
- [Ops Guide](ops/README.md) — Watchdog and service management
- [UI Reference](ui/README.md) — Memory Graph UI features

---

## CI/CD Pipeline

GitHub Actions (`.github/workflows/ci-cd.yml`):
1. **Test** → 2. **Build** → 3. **Deploy** → 4. **Verify** → 5. **Notify**

Required GitHub Secrets:
- `VPS_SSH_KEY` - Private SSH key (ed25519, no passphrase)
- `VPS_HOST` - `103.155.224.225`
- `VPS_USER` - `nurvan`
- `VPS_PORT` - `26421`
- `MCP_API_KEY` - Production API key
- `ADMIN_API_KEY` - Production admin key

---

## Troubleshooting

```bash
# Check service status
docker compose -f docker-compose.prod.yml ps

# View logs
docker compose -f docker-compose.prod.yml logs -f mcp-shared-memory

# Test endpoints
curl -k https://memory.nurvan.web.id/health
curl -k https://memory.nurvan.web.id/sse --max-time 5

# Verify SSL
docker exec mcp-certbot certbot certificates
```

---

## Deploy Order (Critical)

1. Redis (`mcp-redis`)
2. MCP Server (`mcp-shared-memory`) - depends on Redis healthy
3. Redis Commander (`redis-commander`) - depends on Redis
4. Memory Graph UI (`mcp-memory-graph`)
5. Nginx (`mcp-nginx`) - depends on all upstream
6. Certbot (`mcp-certbot`) - SSL auto-renewal