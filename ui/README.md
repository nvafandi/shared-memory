# Memory Graph UI

Interactive **JSON iGraph-style** visualizer for `shared-memory` Redis JSON data.

## Features

- **Live Redis JSON Graph**: Fetches Redis keys and JSON values via `/api/memory` (authenticated with `x-api-key`)
- **Split-Pane Workspace**:
  - **Source JSON** pane with line numbers, syntax coloring, zebra stripes, click-to-jump, raw edit mode, upload, and sample preview
  - **Interactive Graph** pane with Neobrutalist node cards, color-coded primitive badges (`string`, `number`, `boolean`, `null`), and smoothstep orthogonal connectors
- **Namespace Tree & Flat Views**: Group colon-delimited Redis keys (`session:*`, `orch:*`, `agent:*`) as a hierarchy (`TREE (:)`) or inspect raw flat keys (`FLAT KEYS`)
- **Schema (`SHAPE`) Cards**: Arrays of 4+ uniform records automatically fold into compact schema summary cards with field types and coverage percentages, expandable on demand via `Show records`
- **Search & Navigation**: Search across all keys and values (auto-expands collapsed branches), step through matches (`1/N`), switch layout direction (`→` Left-to-Right / `↓` Top-to-Bottom), copy JSONPath breadcrumbs, and view Redis key TTL/type metadata
- **Export**: Download the graph as **SVG Vector**, **PNG Image**, or **JSON Snapshot**

## Running with Docker Compose

### Development
```bash
cd shared-memory
docker-compose up -d
```
Access at: **http://localhost:8081** (Memory Graph UI)

### Production (VPS - Dual Domain)
```bash
cd /opt/shared-memory
docker compose -f docker-compose.prod.yml up -d
```

Access at:
- **Memory Graph UI**: `https://graph.nurvan.web.id`
- **Redis Commander**: `https://redis.nurvan.web.id`

## Services (Production)

| Service | Domain | Internal Port | Description |
|---------|--------|--------------|-------------|
| Redis | — | 6379 (internal) | Data store |
| MCP Server | `graph.nurvan.web.id` | 8000 | shared-memory MCP + `/api/memory` JSON API + SSE |
| Memory Graph UI | `graph.nurvan.web.id` | 8080 (nginx:80) | Web visualizer |
| Redis Commander | `redis.nurvan.web.id` | 8081 | Redis database management UI |
| Nginx Proxy | Both domains | 80/443 (host) | Reverse proxy + SSL termination |

## API Endpoints (via `graph.nurvan.web.id`)

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/health` | GET | No | Health check |
| `/metrics` | GET | No | Prometheus metrics |
| `/sse` | GET | No | MCP Server-Sent Events |
| `/messages/` | POST | No* | MCP message transport (*requires session_id) |
| `/api/memory-graph-public` | GET | No | Public read-only graph data |
| `/api/memory` | GET | `x-api-key` | Full memory graph (requires MCP_API_KEY) |
| `/api/memory/admin/*` | GET | `x-admin-key` | Admin endpoints (requires ADMIN_API_KEY) |

## MCP Protocol Usage

### SSE Connection Flow
```bash
# 1. Get SSE endpoint (returns session_id)
curl -k https://graph.nurvan.web.id/sse

# 2. Initialize session
curl -k https://graph.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'

# 3. Call tools
curl -k https://graph.nurvan.web.id/messages/?session_id=<uuid> \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"commit_session","arguments":{"sessionId":"my-session","agentId":"my-agent","taskSummary":"Task done","outcome":"success"}}}'
```

### Available MCP Tools
- `commit_session` - Store session record
- `get_session` - Retrieve session by ID
- `list_sessions` - List all sessions
- `set_key` - Store key-value pair
- `get_key` - Retrieve value by key
- `del_key` - Delete key
- `health` - Health check
- `stats` - Redis statistics
- `keys` - List all keys
- `flush` - Flush database
- `export` - Export all data
- `import` - Import data

## Architecture

```
Browser (HTTPS)
    │
    ▼
Nginx (graph.nurvan.web.id:443)
    │
    ├── /api/ → MCP Server (port 8000)
    ├── /sse  → MCP Server (port 8000)
    ├── /messages/ → MCP Server (port 8000)
    ├── /health, /metrics → MCP Server (port 8000)
    └── / → Memory Graph UI (port 8080 → nginx:80)

Nginx (redis.nurvan.web.id:443)
    │
    └── / → Redis Commander (port 8081)

Redis (port 6379, internal)
```

## Key Implementation Details

- **Nginx in UI container**: Listens on port 80 (not 8080) due to `10-listen-on-ipv6-by-default.sh`
- **Proxy target**: `proxy_pass http://mcp-shared-memory:8000` for API/SSE endpoints
- **Static assets**: Served directly by UI container's nginx
- **CSP Headers**: Memory Graph UI domain uses standard CSP; Redis Commander domain requires `unsafe-eval` + `unsafe-inline`
- **SSL**: Single Let's Encrypt cert for both domains (SANs)

## Troubleshooting

### Memory Graph UI not loading data
1. Check MCP server health: `curl -k https://graph.nurvan.web.id/health`
2. Verify API key in browser dev tools (X-API-Key header)
3. Check MCP server logs: `docker logs mcp-shared-memory`

### Redis Commander "Loading..." state
- Initial HTML shows "Loading..." - data loads via JavaScript after page load
- Click "Refresh" button in Redis Commander UI
- Check browser console for CSP errors

### CORS / API issues
- Memory Graph UI uses `x-api-key` header (set to `MCP_API_KEY` from `.env`)
- MCP SSE/Messages transport doesn't require API key but needs valid session_id