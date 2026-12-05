#!/usr/bin/env python3
"""Test SSE endpoint with streaming."""

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

def test_sse():
    url = "https://graph.nurvan.web.id/sse"
    print(f"Testing SSE: {url}")
    try:
        response = requests.get(url, timeout=30, verify=False, stream=True)
        print(f"  Status: {response.status_code}")
        print(f"  Content-Type: {response.headers.get('Content-Type')}")
        
        # Read first few events
        event_count = 0
        for line in response.iter_lines():
            if line:
                decoded = line.decode('utf-8', 'replace')
                print(f"  SSE: {decoded}")
                event_count += 1
                if event_count >= 5:
                    break
        
        if event_count > 0:
            print("  ✓ SSE stream working!")
            return True
        else:
            print("  ✗ No SSE events received")
            return False
    except Exception as e:
        print(f"  ERROR: {e}")
        return False

if __name__ == "__main__":
    test_sse()