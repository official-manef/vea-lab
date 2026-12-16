"""Read-only VEA HTTP transport. Build the deployment with site/package.py."""
from http.server import BaseHTTPRequestHandler
import json
from _vea import vea_mcp
from _vea.data import GRAPH, TEXTS


class handler(BaseHTTPRequestHandler):
    compact=False
    def reply(self,code,body=None):
        data=b'' if body is None else json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Allow','POST, GET')
        if data:
            self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(data)

    def origin_ok(self):
        return self.headers.get_all('Origin',[]) in ([],['https://vea.manef.dev'])

    def do_GET(self):
        self.reply(405 if self.origin_ok() else 403)

    def do_POST(self):
        if not self.origin_ok():
            return self.reply(403)
        if self.headers.get_content_type()!='application/json':
            return self.reply(415)
        if self.headers.get('MCP-Protocol-Version','2025-03-26') not in vea_mcp.VERSIONS:
            return self.reply(400)
        try:
            size=int(self.headers.get('Content-Length','0'))
        except ValueError:
            return self.reply(400)
        if not 0<size<=16384:
            return self.reply(413)
        result=vea_mcp.handle(self.rfile.read(size),GRAPH,TEXTS.__getitem__,self.compact)
        if result is None:
            return self.reply(202)
        self.reply(400 if result.get('error',{}).get('code') in (-32700,-32600) else 200,result)
