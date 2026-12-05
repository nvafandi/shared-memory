import sys
sys.path.insert(0, '.')

import asyncio
import os
from memory_client import MemoryClient

async def seed_demo():
    api_key = os.getenv('MCP_API_KEY', 'dev-test-key-123')
    async with MemoryClient(server_url='http://localhost:8000', api_key=api_key) as m:
        # Create a demo session with pipeline data
        sid = "demo-session-001"
        await m.commit_session(
            session_id=sid,
            agent_id="orchestrator",
            task_summary="Fix auth bug in login flow",
            outcome="success",
            decisions=[
                {"agent": "orchestrator", "summary": "Triage: auth bug is JWT expiration race condition", "timestamp": "2026-12-04T10:00:00Z"},
                {"agent": "analyst", "summary": "Root cause: token refresh not atomic, two requests can use same expired token", "timestamp": "2026-12-04T10:05:00Z"},
                {"agent": "developer", "summary": "Fix: add mutex around refresh, add retry with backoff", "timestamp": "2026-12-04T10:15:00Z"},
                {"agent": "tester", "summary": "Regression test: concurrent login with expired token now handled", "timestamp": "2026-12-04T10:30:00Z"},
                {"agent": "reviewer", "summary": "Code review: fix minimal, covers edge cases, tests pass", "timestamp": "2026-12-04T10:40:00Z"},
            ],
            errors=[],
            user_corrections=[],
            belief_updates=[
                "Auth flow uses JWT with 15min expiry",
                "Refresh endpoint is /api/auth/refresh",
                "Race condition occurs when 2+ tabs open",
                "Fix: async lock + exponential backoff retry"
            ]
        )
        
        # Also add some pipeline stage keys that the UI might display
        await m.set_key(f'pipeline:{sid}:orchestrator', {'stage': 'orchestrator', 'status': 'done', 'summary': 'Triaged as JWT race condition'})
        await m.set_key(f'pipeline:{sid}:analyst', {'stage': 'analyst', 'status': 'done', 'summary': 'Root cause: non-atomic refresh'})
        await m.set_key(f'pipeline:{sid}:developer', {'stage': 'developer', 'status': 'done', 'summary': 'Implemented mutex + retry'})
        await m.set_key(f'pipeline:{sid}:tester', {'stage': 'tester', 'status': 'done', 'summary': 'Concurrent login test passes'})
        await m.set_key(f'pipeline:{sid}:reviewer', {'stage': 'reviewer', 'status': 'done', 'summary': 'Approved: minimal fix, tests pass'})
        
        print(f'Demo session {sid} seeded')

asyncio.run(seed_demo())