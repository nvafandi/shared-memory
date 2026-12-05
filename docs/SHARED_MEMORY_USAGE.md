# Shared Memory MCP — Usage Guide

## Architecture Overview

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

## Three Domains, Three Purposes

| Domain | Service | Purpose |
|--------|---------|---------|
| **`memory.nurvan.web.id`** | **MCP Server** | Transaction/data layer - SSE, Messages, API, Health, Metrics |
| **`redis.nurvan.web.id`** | **Redis Commander** | Visual UI for Redis database management |
| **`graph.nurvan.web.id`** | **Memory Graph UI** | Visualization of shared-memory state |

---

## API Keys (Production)

> **⚠️ SECURITY**: These are production keys. Store securely. Rotate periodically.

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

### Using Direct SSE Connection

```bash
# 1. Get SSE endpoint and session_id
curl -k https://memory.nurvan.web.id/sse

# Returns:
# event: endpoint
# data: /messages/?session_id=<uuid>

# 2. Initialize session
curl -k https://memory.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'

# 3. Call tools with API key header
curl -k https://memory.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI=" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"commit_session","arguments":{"sessionId":"my-session","agentId":"my-agent","taskSummary":"Task done","outcome":"success"}}}'
```

---

## Available MCP Tools

| Tool | Description | Parameters |
|------|-------------|------------|
| `commit_session` | Store session record | `sessionId`, `agentId`, `taskSummary`, `outcome`, `decisions`, `errors`, `userCorrections`, `beliefUpdates` |
| `get_session` | Retrieve session by ID | `sessionId` |
| `list_sessions` | List all sessions | (none) |
| `set_key` | Store key-value pair | `key`, `value` |
| `get_key` | Retrieve value by key | `key` |
| `del_key` | Delete key | `key` |
| `health` | Health check | (none) |
| `stats` | Redis statistics | (none) |
| `keys` | List all keys | `pattern?` |
| `flush` | Flush database | (none) |
| `export` | Export all data | (none) |
| `import` | Import data | `data` |

---

## REST API Endpoints (Authenticated)

Base URL: `https://memory.nurvan.web.id`

### Headers Required
```bash
# For regular API access
x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI=

# For admin endpoints
x-admin-key: jQb1PT1c1EVgLk5NV4xSEDVcVaiP+iqDbOZ26xaKR4w=
```

### Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/health` | GET | None | Health check |
| `/metrics` | GET | None | Prometheus metrics |
| `/api/memory` | GET | `x-api-key` | Full memory graph data |
| `/api/memory/admin/*` | GET | `x-admin-key` | Admin endpoints |
| `/api/memory/keys` | GET | `x-api-key` | List all keys |
| `/api/memory/keys/:key` | GET | `x-api-key` | Get specific key |
| `/api/memory/keys/:key` | DELETE | `x-admin-key` | Delete key |

### Example API Calls

```bash
# Health check (no auth)
curl -k https://memory.nurvan.web.id/health

# Get full memory graph (requires API key)
curl -k https://memory.nurvan.web.id/api/memory \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="

# Get specific key
curl -k https://memory.nurvan.web.id/api/memory/keys/session:my-session \
  -H "x-api-key: INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="

# Admin: list all keys
curl -k https://memory.nurvan.web.id/api/memory/admin/keys \
  -H "x-admin-key: jQb1PT1c1EVgLk5NV4xSEDVcVaiP+iqDbOZ26xaKR4w="
```

---

## Redis Commander UI

Access: `https://redis.nurvan.web.id`

- Full Redis database management
- View/edit keys, TTL, types
- JSON viewer for structured data
- No authentication (internal tool)

---

## Memory Graph UI

Access: `https://graph.nurvan.web.id`

- Visual representation of shared-memory state
- Real-time updates
- Search, filter, export (SVG/PNG/JSON)
- No authentication (visualization only)

---

## MCP Protocol Flow

```
Client                          MCP Server (memory.nurvan.web.id)
  │                                    │
  ├── GET /sse ───────────────────────►│
  │◄──── event: endpoint /session_id ──┤
  │                                    │
  ├── POST /messages/?session_id=... ──►│ (initialize)
  │◄──── JSON-RPC response ───────────┤
  │                                    │
  ├── POST /messages/?session_id=... ──►│ (tools/call)
  │◄──── JSON-RPC response ───────────┤
  │                                    │
  │                                    │ (SSE keeps alive with pings)
  ▼                                    ▼
```

---

## Local Development

```bash
# Start all services locally
docker-compose up -d

# Services available at:
# - MCP Server: http://localhost:8000
# - Redis Commander: http://localhost:8081
# - Memory Graph UI: http://localhost:8082
```

---

## Key Management

### Generate New Keys (if needed)

```bash
# On VPS
cd /opt/shared-memory

# Generate new API key
NEW_API_KEY=$(openssl rand -base64 32)
NEW_ADMIN_KEY=$(openssl rand -base64 32)

# Update .env
echo "MCP_API_KEY=$NEW_API_KEY" > .env
echo "ADMIN_API_KEY=$NEW_ADMIN_KEY" >> .env

# Restart MCP server
docker compose -f docker-compose.prod.yml restart mcp-shared-memory
```

### Rotate Keys in GitHub Secrets (for CI/CD)

Update these secrets in GitHub repository settings:
- `MCP_API_KEY`
- `ADMIN_API_KEY`

---

## Troubleshooting

### SSE Connection Fails
```bash
# Test SSE endpoint
curl -k https://memory.nurvan.web.id/sse --max-time 10

# Check MCP server logs
docker logs mcp-shared-memory
```

### API Returns 401
- Verify `x-api-key` header is set correctly
- Check key matches `MCP_API_KEY` in `.env`

### API Returns 404
- Verify endpoint path (e.g., `/api/memory` not `/api/memory-graph-public`)
- Check nginx config routes correctly

### Redis Commander Not Loading Data
- Wait for JavaScript to load (initial "Loading..." is normal)
- Click "Refresh" in UI
- Check browser console for CSP errors

---

## Security Notes

1. **API Keys**: Treat as passwords. Never commit to git.
2. **Network**: All services on isolated Docker network `mcp-net`
3. **SSL**: Let's Encrypt certs auto-renewed every 12 hours
4. **Redis**: Max 256MB memory with LRU eviction
5. **Rate Limiting**: Not yet implemented - consider adding for production

---

## Quick Reference

| Task | Command |
|------|---------|
| Test MCP SSE | `curl -k https://memory.nurvan.web.id/sse --max-time 5` |
| Test Health | `curl -k https://memory.nurvan.web.id/health` |
| Get Memory Graph | `curl -k https://memory.nurvan.web.id/api/memory -H "x-api-key: $MCP_API_KEY"` |
| View Redis Keys | `https://redis.nurvan.web.id` |
| View Graph UI | `https://graph.nurvan.web.id` |
| Check Logs | `docker compose -f docker-compose.prod.yml logs -f mcp-shared-memory` |
| Restart All | `docker compose -f docker-compose.prod.yml restart` |