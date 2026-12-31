"""File-making MCP and download endpoint without storage.

The same spec always makes the same file, so a link carries its own spec after the #.
Browsers do not send that part, so the content stays out of request logs.
"""
import base64
from http.server import BaseHTTPRequestHandler
import json
import re
import zlib

from _vea import maker, vea_mcp
from _vea.maker import server

SITE = 'https://vea.manef.dev'
MAX_BODY = 256 * 1024
MAX_TEXT = 80 * 1024
# Shared words make links shorter. Changing this breaks every link that exists: add a new version instead.
WORDS = (b'"pitch-deck""landing-page""invoice"{"language":"id","accent":"#"currency":"IDR","tax_percent":11,"payment":"notes":"seller":{"name":"address":"email":'
         b'"phone":"buyer":{"name":"number":"INV-2026"issued":"2026-"due":"2026-"items":[{"description":"quantity":1,"unit_price":000}],"sections":['
         b'"slides":[{"layout":"title":"subtitle":"headline":"body":"text":"label":"value":"points":["href":"https://wa.me/62')


def seal(skill, spec):
    pack = zlib.compressobj(9, zlib.DEFLATED, 15, 9, zdict=WORDS)
    raw = pack.compress(json.dumps([skill, spec], ensure_ascii=False, separators=(',', ':')).encode('utf8')) + pack.flush()
    return '1' + base64.urlsafe_b64encode(raw).decode().rstrip('=')


def unseal(key):
    """Return (skill, spec), or None for a damaged key. zlib's checksum finds a miscopied character."""
    if not isinstance(key, str) or len(key) > MAX_BODY or not re.fullmatch(r'1[\w-]+', key, re.A):
        return None
    try:
        pack = zlib.decompressobj(zdict=WORDS)
        raw = pack.decompress(base64.urlsafe_b64decode(key[1:] + '=' * (-len(key[1:]) % 4)), MAX_TEXT)
        if not pack.eof or pack.unused_data:
            return None
        skill, spec = json.loads(raw)
    except (ValueError, zlib.error, RecursionError):
        return None
    return (skill, spec) if isinstance(skill, str) and skill in maker.menu() and isinstance(spec, dict) else None


class Link:
    """Delivery that keeps nothing."""
    def put(self, skill, spec, raw, report):
        return dict(file=f'{SITE}/file#{seal(skill, spec)}')

    def spec(self, key):
        found = unseal(key.rsplit('#', 1)[-1])
        if not found:
            raise ValueError('This link is incomplete or was changed while copying. Send the exact link, or call vea_make with the complete spec.')
        return found


PRIVACY = (
    'Use only approved non-sensitive content. Before submission, tell the user that the public service '
    'receives the document and anyone with the link can recover its contents. Links have no built-in expiry. '
    'Opening one sends the content back to the service. Never send personal data, secrets or account numbers. '
    'For private work use an approved offline CLI instead.'
)


def definitions():
    tools = server.definitions()
    for tool in tools:
        if tool['name'] in ('vea_make', 'vea_revise'):
            tool['description'] = PRIVACY + ' ' + tool['description']
        if tool['name'] == 'vea_revise':
            tool['inputSchema']['properties']['id'] = dict(type='string', description='The complete file link returned by vea_make.')
    return tools


INSTRUCTIONS = PRIVACY + ' ' + server.INSTRUCTIONS + ' Copy the whole file link exactly, as a Markdown link with a short label. It opens a page with the download button.'


class handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        """Requests hold user content, so nothing is logged."""

    def reply(self, status, body=b'', mime='application/json', **headers):
        self.send_response(status)
        for key, value in {'Content-Type': mime, 'Content-Length': str(len(body)), 'Cache-Control': 'no-store', 'Allow': 'POST',
                           'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', **headers}.items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(405)

    def do_POST(self):
        if self.headers.get_all('Origin', []) not in ([], [SITE], ['https://' + self.headers.get('Host', '')]):
            return self.reply(403)
        length = self.headers.get('Content-Length', '')
        if not re.fullmatch(r'\d{1,9}', length, re.A):
            return self.reply(411)
        if int(length) > MAX_BODY:
            return self.reply(413)
        self.answer(self.rfile.read(int(length)))

    def answer(self, body):
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415)
        try:
            message = json.loads(body)
        except (ValueError, RecursionError):
            return self.reply(400, json.dumps({'jsonrpc': '2.0', 'id': None, 'error': {'code': -32700, 'message': 'Parse error'}}).encode())
        answer = vea_mcp.respond(message, definitions(), lambda name, args: server.call(Link(), name, args), 'vea-make', INSTRUCTIONS)
        self.reply(202) if answer is None else self.reply(200, json.dumps(answer).encode())


class FileHandler(handler):
    """Make the file again from the key that the /file page sends."""
    def answer(self, body):
        found = unseal(body.decode('ascii', 'replace'))
        if not found:
            return self.reply(400)
        try:
            raw, report = maker.make(*found)
        except ValueError:
            return self.reply(422)
        # Never a browsable type: only the /file page shows the content, in a sandbox.
        self.reply(200, raw, 'application/octet-stream', **{'Content-Disposition': f'attachment; filename="{report["filename"]}"'})
