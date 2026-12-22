"""Expose the file download as a Vercel Python entry point."""
from _vea.make_transport import FileHandler


class handler(FileHandler):
    pass
