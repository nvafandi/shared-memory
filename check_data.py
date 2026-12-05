import sys
sys.path.insert(0, '.')

import asyncio
import os
from memory_client import MemoryClient

async def check():
    api_key = os.getenv('MCP_API_KEY')
    print('key:', api_key[:6]+'...' if api_key else 'NOT SET')
    async with MemoryClient(server_url='http://localhost:8000', api_key=api_key) as m:
        print('list_sessions:', await m.list_sessions())
        print('get test_session:', await m.get_key('test_session'))
        print('get test_data:', await m.get_key('test_data'))
        print('get graph_sample:', await m.get_key('graph_sample'))

asyncio.run(check())