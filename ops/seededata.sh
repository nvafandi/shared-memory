#!/bin/bash
# Seed initial data into shared-memory for testing
export MCP_API_KEY=dev-test-key-123
export ADMIN_API_KEY=dev-admin-key-456

# Start docker compose if not running
cd "$(dirname "$0")" && docker compose up -d

# Wait for server to be ready
sleep 10

# Seed test data using memory client
python3 -c "
import asyncio
from memory_client import MemoryClient

async def seed_data():
    async with MemoryClient() as mem:
        # Create test session
        await mem.set_key('test_session', 'test_session_123')
        
        # Create test data
        await mem.set_key('test_data', {'nodes': ['node1', 'node2'], 'edges': [{'from': 'node1', 'to': 'node2'}]})
        
        # Create test graph structure
        await mem.set_key('graph_sample', {
            'type': 'graph',
            'data': {
                'nodes': [{'id': 'A', 'label': 'Node A'}, {'id': 'B', 'label': 'Node B'}],
                'edges': [{'source': 'A', 'target': 'B'}]
            }
        })
        print('Seeding complete')

asyncio.run(seed_data())
"