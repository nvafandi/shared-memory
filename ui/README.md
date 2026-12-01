# Memory Graph UI

Visualizer for dev-team shared-memory MCP data.

## Features

- Graph visualization of sessions, pipeline stages, agents, decisions, and best practices
- Real-time highlighting of recently updated nodes (pulsing red border)
- Search & filter by node ID, label, or key pattern
- Detail panel showing key pattern, writer/readers, TTL, last updated, sample data
- Export graph as JSON

## Running with Docker Compose

```bash
cd shared-memory
docker-compose up -d
```

Access at: **http://localhost:8081**

## Services

| Service | Port | Description |
|---------|------|-------------|
| Redis | 6379 (internal) | Data store |
| MCP Server | 8000 | shared-memory MCP |
| Memory Graph UI | 8081 | Web visualizer |

## Key Patterns Visualized

| Node Type | Key Pattern | TTL |
|-----------|-------------|-----|
| Session | `session:*` | 24h |
| Pipeline | `knowledge:dev-team:session:<id>:<stage>` | 24h |
| Agent | `knowledge:dev-team:session:<id>:agent:<role>:*` | 24h |
| Decision | `knowledge:dev-team:decisions:<topic>` | 7d |
| Best Practice | `knowledge:dev-team:best-practices:<topic>` | 7d |
