## Summary

This PR implements a complete dual-domain HTTPS deployment on VPS with two services:

### Services
| Domain | Service | Description |
|--------|---------|-------------|
| `redis.nurvan.web.id` | Redis Commander | Redis database management UI (port 8081) |
| `graph.nurvan.web.id` | Memory Graph UI + MCP | Memory visualization + MCP SSE/API endpoints (ports 8080/8000) |

### Key Changes

**docker-compose.prod.yml**
- Added `ports: - "8081:8081"` for redis-commander service (was missing)
- All 6 services with `restart: unless-stopped`

**nginx/prod.conf**
- Dual server blocks with SSL for both domains
- Single Let's Encrypt cert with both domains as SANs
- CSP headers: `unsafe-eval` + `unsafe-inline` for Redis Commander (ejs.min.js requirement)
- ACME challenge locations for certbot auto-renewal
- Proper proxy routing for SSE, Messages, Health, Metrics, API endpoints

**Documentation Updated**
- README.md - Complete deployment guide with architecture diagram
- DEPLOY_VPS.md - VPS deployment steps with manual/automated options
- ops/README.md - Watchdog and service management
- ui/README.md - Memory Graph UI features and API reference
- TEST_REPORT.md - Comprehensive test results
- test_vps_services.py - Automated test script

### Verified Working
- Redis Commander UI loads with data (6 keys in Redis)
- Memory Graph UI loads
- MCP SSE streaming (returns session endpoint + pings)
- MCP Messages transport (requires valid session_id)
- Health/Metrics endpoints
- Authenticated API (returns 401 without key, 200 with key)
- SSL certificates valid until 2027-03-04
- Certbot auto-renewal every 12 hours

### CI/CD
- GitHub Actions workflow updated for direct HTTPS deployment
- Required secrets: VPS_SSH_KEY, VPS_HOST, VPS_USER, VPS_PORT

### Breaking Changes
None - this is a new dual-domain architecture replacing single-domain deployment.

### Deployment
```bash
# On VPS
cd /opt/shared-memory
git pull origin feature/redis-ui-v2
chmod +x deploy_vps_standalone.sh
./deploy_vps_standalone.sh
```