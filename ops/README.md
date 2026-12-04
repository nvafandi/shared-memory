# Ops — watchdog & auto-start shared-memory

Keeps dual-domain deployment alive on VPS: `redis.nurvan.web.id` + `graph.nurvan.web.id`.

## Services Managed
| Domain | Service | Description |
|--------|---------|-------------|
| `redis.nurvan.web.id` | Redis Commander | Redis database management UI |
| `graph.nurvan.web.id` | Memory Graph UI + MCP | Memory visualization + MCP SSE/API |

## Already Installed on VPS
To reinstall watchdog:

```bash
sudo cp sm_watchdog.sh /usr/local/bin/sm-watchdog.sh
sudo chmod +x /usr/local/bin/sm-watchdog.sh
sudo cp sm_watchdog.service sm_watchdog.timer /etc/systemd/system/
sudo mkdir -p /etc/systemd/system/timers.target.wants
sudo ln -sf /etc/systemd/system/sm_watchdog.timer /etc/systemd/system/timers.target.wants/sm_watchdog.timer
sudo systemctl start sm_watchdog.timer
```

Note: `systemctl enable` failed on this VPS ("unit does not exist") despite files existing — use manual symlink + `systemctl start` as shown. Log: `/var/log/sm_watchdog.log`.

## Docker Compose Services (restart: unless-stopped)
All 6 services use `restart: unless-stopped` in `docker-compose.prod.yml`:
- `mcp-redis` - Redis database
- `mcp-shared-memory` - MCP Server (SSE, API, Messages)
- `redis-commander` - Redis Commander UI
- `mcp-memory-graph` - Memory Graph UI
- `mcp-nginx` - Reverse proxy (ports 80/443 on host)
- `mcp-certbot` - SSL auto-renewal (every 12 hours)

## Systemd Services Already Enabled
- `docker` - Docker daemon
- `nginx` - Host nginx (stopped, ports 80/443 freed for Docker nginx)
- `cloudflared` - Cloudflare tunnel (if used)

## Health Checks
```bash
# Quick health check
curl -k https://127.0.0.1/health -H 'Host: graph.nurvan.web.id'
curl -k https://127.0.0.1/ -H 'Host: redis.nurvan.web.id' | head -5

# Full service status
docker compose -f /opt/shared-memory/docker-compose.prod.yml ps

# View logs
docker compose -f /opt/shared-memory/docker-compose.prod.yml logs -f
```