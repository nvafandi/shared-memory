# Memory Graph Deployment Guide

## Memory Graph Deployment Guide

### Overview
The Memory Graph UI provides a real-time visualization of the shared-memory state in the dev-team project. It shows:
- Sessions and their pipeline stages
- Agent connections to each stage
- Decision and best practice nodes
- Real-time highlighting of recently updated nodes

### Deployment Options

#### Option 1: Docker Compose (Recommended for Development)
```bash
cd C:\Users\nurvan\Documents\project\nvafandi\shared-memory
docker-compose up -d
```

### Production Deployment (VPS)

For production deployment on a VPS:

#### 1. Setup Requirements
- Domain: `redis.nurvan.web.id`
- VPS with Docker installed
- Port 80/443 open

#### 2. Deployment Steps

```bash
# 1. Clone the shared-memory repo
git clone https://github.com/nvafandi/shared-memory.git
cd shared-memory

# 2. Copy the production deployment files
cp docker-compose.prod.yml docker-compose.yml

# 3. Set up SSL certificates (first time only)
./deploy_vps.sh

# 2. Access the Memory Graph UI
http://localhost:8081
```

### Access Points

| Service | URL | Description |
|---------|-----|-------------|
| Memory Graph UI | `https://redis.nurvan.web.id` | Web visualizer for shared-memory state |
| MCP Server (SSE) | `https://redis.nurvan.web.id/sse` | Real-time event stream |
| MCP Messages | `https://redis.nurvan.web.id/messages/` | POST endpoint for MCP messages |
| Health Check | `https://redis.nurvan.web.id/health` | Health check endpoint |

### Key Features

- **Real-time visualization** of shared-memory state
- **Node highlighting**: Recently updated nodes have a pulsing red border
- **Search & filter**: Find nodes by ID, label, or key pattern
- **Detailed view**: Click any node to see key pattern, writer/readers, TTL, last updated, and sample data
- **Export**: Download graph as JSON for external analysis

### Architecture

```
Browser (HTTPS) 
   │
   ▼
Nginx Reverse Proxy (port 8080) 
   │
   ├──► Redis (port 6379, internal)
   │
   └──▼ Nginx proxies:
         ├─ MCP Server (port 8000) - SSE endpoint
         └─ Memory Graph UI (port 8080)
```

### Key Changes Made

1. **docker-compose.yml**: Added `nginx` service with proper SSL configuration
2. **nginx/prod.conf**: Production-ready Nginx config with SSL and routing
3. **deploy_vps.sh**: Automated deployment script for VPS
4. **nginx/prod.conf**: Production-ready Nginx configuration with SSL and proper routing
5. **nginx/prod.conf**: Production-ready Nginx configuration with SSL and proper routing
6. **docker-compose.prod.yml**: Complete production compose file with all services
7. **nginx/prod.conf**: Production-ready Nginx configuration with SSL and proper routing
8. **ui/Dockerfile**: Nginx-based container for the memory graph UI

### Important Notes

1. **Redis Commander**: Removed from deployment - no longer needed
2. **SSL Certificates**: Use `certbot` to generate certificates for `redis.nurvan.web.id`
3. **Certbot Auto-Renewal**: The certbot service runs continuously to renew certificates
4. **Network Security**: All services run on Docker networks with proper isolation
5. **Resource Limits**: Redis has memory limits to prevent OOM issues

**Deploy in order:**
1. Start Redis and MCP server
2. Deploy Nginx reverse proxy
3. Deploy memory-graph-ui
4. Run certbot to generate SSL certificates
5. Verify at `https://redis.nurvan.web.id`