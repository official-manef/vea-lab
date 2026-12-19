"""Expose the checked read-only handler as a Vercel Python entry point."""
from _vea.transport import handler as StandardHandler


class handler(StandardHandler):
    compact = False
