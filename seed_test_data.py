import asyncio
import sys

from memory_client import MemoryClient

sys.path.insert(0, '.')

async def seed_data():
    async with MemoryClient(
        server_url='http://localhost:8000',
        api_key='dev-test-key-123'
    ) as mem:
        # Seed test data
        await mem.set_key('test_session', 'test_session_123')
        await mem.set_key('test_data', {'nodes': ['node1', 'node2'], 'edges': [{'from': 'node1', 'to': 'node2'}]})
        await mem.set_key('graph_sample', {
            'type': 'graph',
            'data': {
                'nodes': [{'id': 'A', 'label': 'Node A'}, {'id': 'B', 'label': 'Node B'}],
                'edges': [{'source': 'A', 'target': 'B'}]
            }
        })
        print('Seeding complete')

asyncio.run(seed_data())