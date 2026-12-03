"""
Shared MCP client wrapper for Shared-Memory.

Single source of truth for connecting to the MCP server and calling tools.
Used by orchestrator.py, agent_base.py, and any custom agent.
"""

import json
from contextlib import AsyncExitStack
from typing import Any, Self

from dotenv import load_dotenv