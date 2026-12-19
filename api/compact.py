"""The compact endpoint uses the same checked transport as /api/mcp."""
from _vea.transport import handler as StandardHandler


class handler(StandardHandler):
    compact = True
