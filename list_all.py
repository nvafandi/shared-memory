import sys
sys.path.insert(0, '.')

import asyncio
import os
from memory_client import MemoryClient

async def list_all():
    api_key = os.getenv('MCP_API_KEY')
    admin_key = os.getenv('ADMIN_API_KEY')
    async with MemoryClient(server_url='http://localhost:8000', api_key=api_key) as m:
        print('=== Sessions ===')
        sessions = await m.list_sessions()
        for s in sessions.get('sessions', []):
            detail = await m.get_session(s)
            print(f'  {s}: {detail}')
        
        print('\n=== All Keys (admin_keys) ===')
        keys = await m.admin_keys(pattern='*')
        for k in keys.get('keys', []):
            print(f'  {k}')

asyncio.run(list_all())