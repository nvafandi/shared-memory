#!/usr/bin/env python3
"""Test script to verify VPS deployment of shared-memory services."""

import asyncio
import json
import os
import sys
from urllib.parse import urlparse

# Test configuration
REDIS_DOMAIN = "https://redis.nurvan.web.id"
GRAPH_DOMAIN = "https://graph.nurvan.web.id"

# Default test endpoints based on nginx configuration
REDIS_COMMANDER_URL = f"{REDIS_DOMAIN}/"
GRAPH_API_URL = f"{GRAPH_DOMAIN}/api/"
GRAPH_SSE_URL = f"{GRAPH_DOMAIN}/sse"
GRAPH_METRICS_URL = f"{GRAPH_DOMAIN}/metrics"
GRAPH_HEALTH_URL = f"{GRAPH_DOMAIN}/health"

# API key for authenticated tests (would be set in real environment)
API_KEY = "test-api-key-1234567890"
ADMIN_API_KEY = "admin-test-key-1234567890"

def check(name, ok, detail=""):
    """Simple check function for test results."""
    print(("PASS " if ok else "FAIL ") + name + ((" -> " + str(detail)) if detail else ""))

async def check_website(url, name):
    """Check if a website is accessible via HTTPS."""
    import httpx
    
    try:
        async with httpx.AsyncClient(verify=False, timeout=10.0) as client:
            response = await client.get(url)
            if response.status_code == 200:
                check(f"{name} reachable", True, f"HTTP {response.status_code}")
                return True
            else:
                check(f"{name} reachable", False, f"HTTP {response.status_code}")
                return False
    except Exception as e:
        check(f"{name} reachable", False, f"Error: {str(e)}")
        return False

async def check_api_endpoint(url, api_key=None, name="API endpoint"):
    """Check if an API endpoint is working."""
    import httpx
    
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key
    
    try:
        async with httpx.AsyncClient(verify=False, timeout=10.0) as client:
            response = await client.get(url, headers=headers)
            if response.status_code == 200:
                check(f"{name} working", True, f"HTTP {response.status_code}")
                return True
            else:
                check(f"{name} working", False, f"HTTP {response.status_code}")
                return False
    except Exception as e:
        check(f"{name} working", False, f"Error: {str(e)}")
        return False

async def check_sse_endpoint(url, api_key=None, name="SSE endpoint"):
    """Check if SSE endpoint is working."""
    import httpx
    
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key
    
    try:
        async with httpx.AsyncClient(verify=False, timeout=10.0) as client:
            # For SSE, we just check if the connection can be established
            response = await client.get(url, headers=headers)
            if response.status_code == 200:
                check(f"{name} working", True, f"HTTP {response.status_code}")
                return True
            else:
                check(f"{name} working", False, f"HTTP {response.status_code}")
                return False
    except Exception as e:
        check(f"{name} working", False, f"Error: {str(e)}")
        return False

async def check_redis_commander():
    """Test Redis Commander accessibility."""
    print("Testing Redis Commander...")
    success = await check_website(REDIS_COMMANDER_URL, "Redis Commander UI")
    return success

async def check_memory_graph_ui():
    """Test Memory Graph UI accessibility."""
    print("Testing Memory Graph UI...")
    success = await check_website(GRAPH_DOMAIN + "/", "Memory Graph UI")
    return success

async def check_api_endpoints():
    """Test API endpoints."""
    print("Testing API endpoints...")
    
    # Public endpoints (no API key required)
    public_success = True
    public_success &= await check_api_endpoint(GRAPH_METRICS_URL, name="Metrics API (public)")
    public_success &= await check_api_endpoint(GRAPH_HEALTH_URL, name="Health API (public)")
    public_success &= await check_api_endpoint(f"{GRAPH_DOMAIN}/api/memory-graph-public", name="Memory Graph Public API")
    
    # Authenticated endpoints
    auth_success = True
    auth_success &= await check_api_endpoint(GRAPH_API_URL, api_key=API_KEY, name="API (authenticated)")
    auth_success &= await check_api_endpoint(GRAPH_HEALTH_URL, api_key=API_KEY, name="Health API (authenticated)")
    
    # Admin endpoints
    admin_success = True
    admin_success &= await check_api_endpoint(GRAPH_API_URL, api_key=ADMIN_API_KEY, name="Admin API (admin key)")
    admin_success &= await check_api_endpoint(GRAPH_HEALTH_URL, api_key=ADMIN_API_KEY, name="Admin Health API")
    
    return public_success and auth_success and admin_success

async def check_sse_endpoint_test():
    """Test MCP SSE endpoint."""
    print("Testing MCP SSE endpoint...")
    success = await check_sse_endpoint(GRAPH_SSE_URL, api_key=API_KEY)
    return success

async def run_all_tests():
    """Run all verification tests."""
    print("=" * 60)
    print("Testing Shared-Memory VPS Deployment")
    print("=" * 60)
    
    results = []
    
    # Test 1: Redis Commander UI
    results.append(("Redis Commander UI", await check_redis_commander()))
    
    # Test 2: Memory Graph UI
    results.append(("Memory Graph UI", await check_memory_graph_ui()))
    
    # Test 3: API endpoints
    results.append(("API Endpoints", await check_api_endpoints()))
    
    # Test 4: SSE endpoint
    results.append(("MCP SSE Endpoint", await check_sse_endpoint_test()))
    
    # Summary
    print("\n" + "=" * 60)
    print("TEST SUMMARY")
    print("=" * 60)
    
    passed = 0
    total = len(results)
    
    for name, success in results:
        status = "PASS" if success else "FAIL"
        print(f"{status}: {name}")
        if success:
            passed += 1
    
    print(f"\n{passed}/{total} tests passed")
    
    if passed == total:
        print("✅ All tests passed!")
        return True
    else:
        print("❌ Some tests failed!")
        return False

if __name__ == "__main__":
    # Run the tests
    success = asyncio.run(run_all_tests())
    sys.exit(0 if success else 1)