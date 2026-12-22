"""Expose the file-making MCP as a Vercel Python entry point."""
from _vea.make_transport import handler as MakeHandler


class handler(MakeHandler):
    pass
