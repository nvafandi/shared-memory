#!/usr/bin/env python3
"""Test MCP Messages endpoint with proper session handling."""

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

def test_mcp_messages():
    """Test MCP messages endpoint with session from SSE."""
    print("Testing MCP Messages endpoint with proper session...")
    
    # First, get a session from SSE
    sse_url = "https://graph.nurvan.web.id/sse"
    session_id = None
    
    try:
        resp = requests.get(sse_url, timeout=15, verify=False, stream=True)
        if resp.status_code == 200:
            for line in resp.iter_lines():
                if line:
                    decoded = line.decode('utf-8', 'replace')
                    print(f"  SSE: {decoded}")
                    if 'session_id=' in decoded:
                        # Extract session_id
                        import re
                        match = re.search(r'session_id=([^&\s]+)', decoded)
                        if match:
                            session_id = match.group(1)
                            print(f"  Found session_id: {session_id}")
                            break
    except Exception as e:
        print(f"  SSE Error: {e}")
        return
    
    if not session_id:
        print("  Could not get session_id from SSE")
        return
    
    # Now test messages endpoint with session_id
    messages_url = f"https://graph.nurvan.web.id/messages/?session_id={session_id}"
    print(f"\n  Testing POST to: {messages_url}")
    
    try:
        resp = requests.post(
            messages_url,
            json={"jsonrpc": "2.0", "method": "initialize", "id": 1},
            timeout=15,
            verify=False
        )
        print(f"  Status: {resp.status_code}")
        print(f"  Response: {resp.text[:500]}")
    except Exception as e:
        print(f"  Error: {e}")

if __name__ == "__main__":
    test_mcp_messages()