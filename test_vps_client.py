import asyncio
import sys

from memory_client import MemoryClient

sys.path.insert(0, ".")

async def test():
    async with MemoryClient(
        server_url="https://redis.nurvan.web.id:8443",
        api_key="INrL/ewkcLamG79hhuG17DfdSAqdUh29zDGNGqD3SkI="
    ) as mem:
        result = await mem.get_key("test_key")
        print(f"get_key: {result}")
        result = await mem.set_key("test_key", {"hello": "world"})
        print(f"set_key: {result}")
        result = await mem.get_key("test_key")
        print(f"get_key: {result}")

asyncio.run(test())