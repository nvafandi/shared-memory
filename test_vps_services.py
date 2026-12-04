#!/usr/bin/env python3
"""Test VPS deployment of shared-memory services."""

import paramiko
import time
import json
import requests
from urllib.parse import urljoin

# VPS connection details
VPS_HOST = "103.155.224.225"
VPS_PORT = 26421
VPS_USER = "nurvan"
VPS_PASSWORD = "kmzwa2027sAA!"

# Service URLs
BASE_URL = "https://graph.nurvan.web.id"
REDIS_COMMANDER_URL = "https://redis.nurvan.web.id:8081"  # This might be separate

def ssh_connect():
    """Create SSH connection to VPS."""
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(
        hostname=VPS_HOST,
        port=VPS_PORT,
        username=VPS_USER,
        password=VPS_PASSWORD,
        timeout=30
    )
    return client

def run_ssh_command(client, command):
    """Run command over SSH and return output."""
    _, stdout, stderr = client.exec_command(command, timeout=60)
    out = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace")
    exit_code = stdout.channel.recv_exit_status()
    return exit_code, out, err

def test_docker_containers(client):
    """Check Docker containers are running."""
    print("\n=== Testing Docker Containers ===")
    exit_code, out, err = run_ssh_command(client, "docker compose -f /home/nurvan/nvafandi-shared-memory/docker-compose.prod.yml ps")
    print(f"Exit code: {exit_code}")
    print(f"Output:\n{out}")
    if err:
        print(f"Errors:\n{err}")
    return exit_code == 0

def test_https_endpoints():
    """Test HTTPS endpoints are accessible."""
    print("\n=== Testing HTTPS Endpoints ===")
    results = {}
    
    endpoints = [
        ("Redis Commander", "https://redis.nurvan.web.id:8081/"),
        ("Memory Graph UI", "https://graph.nurvan.web.id/"),
        ("Health Check", "https://graph.nurvan.web.id/health"),
        ("MCP SSE", "https://graph.nurvan.web.id/sse"),
        ("MCP Messages", "https://graph.nurvan.web.id/messages/"),
    ]
    
    for name, path in endpoints:
        url = urljoin(BASE_URL, path) if "redis.nurvan.web.id" not in path else urljoin(REDIS_COMMANDER_URL, path)
        try:
            resp = requests.get(url, timeout=30, verify=False)
            results[name] = {"status": resp.status_code, "accessible": resp.status_code < 400}
            print(f"  {name} ({url}): {resp.status_code} {'✓' if resp.status_code < 400 else '✗'}")
        except Exception as e:
            results[name] = {"status": "error", "accessible": False, "error": str(e)}
            print(f"  {name} ({url}): ERROR - {e}")
    
    return results

def test_mcp_sse():
    """Test MCP SSE endpoint."""
    print("\n=== Testing MCP SSE Endpoint ===")
    try:
        resp = requests.get(f"{BASE_URL}/sse", timeout=30, verify=False, stream=True)
        print(f"  SSE Status: {resp.status_code}")
        print(f"  SSE Content-Type: {resp.headers.get('Content-Type')}")
        # Read first few lines
        for i, line in enumerate(resp.iter_lines()):
            if i >= 5:
                break
            print(f"  SSE Line: {line.decode('utf-8', 'replace')}")
        return resp.status_code == 200
    except Exception as e:
        print(f"  SSE ERROR: {e}")
        return False

def test_api_endpoints():
    """Test API endpoints (public and authenticated)."""
    print("\n=== Testing API Endpoints ===")
    results = {}
    
    # Public endpoints
    public_endpoints = [
        ("Health", "/health"),
        ("Memory Graph UI", "/"),
    ]
    
    for name, path in public_endpoints:
        url = urljoin(BASE_URL, path)
        try:
            resp = requests.get(url, timeout=30, verify=False)
            results[name] = {"status": resp.status_code, "accessible": resp.status_code < 400}
            print(f"  {name}: {resp.status_code} {'✓' if resp.status_code < 400 else '✗'}")
        except Exception as e:
            results[name] = {"status": "error", "accessible": False, "error": str(e)}
            print(f"  {name}: ERROR - {e}")
    
    # Authenticated endpoints would need API key
    # We'll just test they respond (even if 401)
    auth_endpoints = [
        ("MCP Messages (POST)", "/messages/"),
    ]
    
    for name, path in auth_endpoints:
        url = urljoin(BASE_URL, path)
        try:
            resp = requests.post(url, json={"jsonrpc":"2.0", "method":"initialize", "id":1}, timeout=30, verify=False)
            results[name] = {"status": resp.status_code, "accessible": True}  # 401/405 means endpoint exists
            print(f"  {name}: {resp.status_code} {'✓' if resp.status_code < 500 else '✗'}")
        except Exception as e:
            results[name] = {"status": "error", "accessible": False, "error": str(e)}
            print(f"  {name}: ERROR - {e}")
    
    return results

def test_redis_data(client):
    """Test if Redis has data."""
    print("\n=== Testing Redis Data ===")
    exit_code, out, err = run_ssh_command(client, "docker exec mcp-redis redis-cli INFO memory")
    print(f"  Redis Memory Info:\n{out}")
    
    exit_code, out, err = run_ssh_command(client, "docker exec mcp-redis redis-cli DBSIZE")
    print(f"  Redis DB Size: {out.strip()}")
    
    exit_code, out, err = run_ssh_command(client, "docker exec mcp-redis redis-cli KEYS '*'")
    print(f"  Redis Keys: {out.strip()}")
    
    return True

def main():
    print("=" * 60)
    print("Testing VPS Deployment: shared-memory on redis.nurvan.web.id")
    print("=" * 60)
    
    # Test via SSH
    print("\nConnecting to VPS...")
    client = ssh_connect()
    print("Connected!")
    
    try:
        # 1. Test Docker containers
        test_docker_containers(client)
        
        # 2. Test Redis data
        test_redis_data(client)
        
        # 3. Test Redis Commander
        test_redis_commander(client)
        
    finally:
        client.close()
    
    # 4. Test HTTPS endpoints (from local)
    test_https_endpoints()
    
    # 5. Test MCP SSE
    test_mcp_sse()
    
    # 5. Test API endpoints
    test_api_endpoints()
    
    print("\n" + "=" * 60)
    print("Testing Complete")
    print("=" * 60)

if __name__ == "__main__":
    import urllib3
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
    main()