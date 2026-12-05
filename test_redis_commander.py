#!/usr/bin/env python3
"""Test Redis Commander accessibility."""

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Redis Commander is configured on redis.nurvan.web.id domain
REDIS_CMD_URL = "https://redis.nurvan.web.id"

def test_redis_commander():
    print(f"Testing Redis Commander at: {REDIS_CMD_URL}")
    
    try:
        response = requests.get(REDIS_CMD_URL, timeout=10, verify=False)
        print(f"  Status: {response.status_code}")
        print(f"  Content-Type: {response.headers.get('Content-Type')}")
        print(f"  Content length: {len(response.content)}")
        
        # Check if it's Redis Commander UI
        if "Redis Commander" in response.text or "redis-commander" in response.text.lower():
            print("  ✓ Redis Commander UI detected!")
            return True
        elif response.status_code == 200:
            print("  ? Returns 200 but not Redis Commander UI")
            return True
        else:
            print("  ✗ Not Redis Commander")
            return False
    except Exception as e:
        print(f"  ERROR: {e}")
        return False

def test_api_endpoints():
    """Test API endpoints on both domains."""
    print("\n--- Testing API Endpoints ---")
    
    domains = [
        ("redis.nurvan.web.id", "https://redis.nurvan.web.id"),
        ("graph.nurvan.web.id", "https://graph.nurvan.web.id"),
    ]
    
    for name, base in domains:
        print(f"\n  Domain: {name}")
        
        # Test /api/ endpoints
        try:
            resp = requests.get(f"{base}/api/", timeout=10, verify=False)
            print(f"    /api/: {resp.status_code}")
        except Exception as e:
            print(f"    /api/: ERROR - {e}")
        
        # Test /api/memory
        try:
            resp = requests.get(f"{base}/api/memory", timeout=10, verify=False)
            print(f"    /api/memory: {resp.status_code}")
        except Exception as e:
            print(f"    /api/memory: ERROR - {e}")

if __name__ == "__main__":
    test_redis_commander()
    test_api_endpoints()