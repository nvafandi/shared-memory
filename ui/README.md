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

```bash
cd shared-memory
docker-compose up -d
```

Access at: **http://localhost:8081** (or `https://redis.nurvan.web.id` in production)

## Services

| Service | Port | Description |
|---------|------|-------------|
| Redis | 6379 (internal) | Data store |
| MCP Server | 8000 | shared-memory MCP + `/api/memory` JSON API |
| Memory Graph UI | 8081 | Web visualizer (Nginx proxies `/api/` to MCP server) |
