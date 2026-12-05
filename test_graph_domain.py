#!/usr/bin/env python3
"""Test graph.nurvan.web.id domain."""

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

BASE_URL = "https://graph.nurvan.web.id"

def test_endpoint(url, expected_status=200):
    try:
        response = requests.get(url, timeout=10, verify=False)
        status = response.status_code
        print(f"  {url}: {status} {'✓' if status == expected_status else '✗'}")
        return status == expected_status
    except Exception as e:
        print(f"  {url}: ERROR - {e}")
        return False

def main():
    print("=" * 60)
    print("Testing graph.nurvan.web.id Domain")
    print("=" * 60)
    
    endpoints = [
        ("Memory Graph UI", f"{BASE_URL}/", 200),
        ("Health Check", f"{BASE_URL}/health", 200),
        ("MCP SSE", f"{BASE_URL}/sse", 200),
        ("MCP Messages", f"{BASE_URL}/messages/", 405),  # POST-only
        ("Metrics", f"{BASE_URL}/metrics", 200),
    ]
    
    results = []
    for name, url, expected in endpoints:
        success = test_endpoint(url, expected)
        results.append((name, url, expected, success))
    
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    
    passed = 0
    total = len(results)
    for name, url, expected, success in results:
        status = "PASS" if success else "FAIL"
        if success:
            passed += 1
        print(f"  {status}: {name} ({url})")
    
    print(f"\nPassed: {passed}/{total}")
    
    if passed == total:
        print("✓ All tests passed!")
    else:
        print("✗ Some tests failed")
    
    return passed == total

if __name__ == "__main__":
    main()