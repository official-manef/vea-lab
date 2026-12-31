"""Run both file-making functions offline with python3 site/test_make.py PATH."""
import base64
from http.client import HTTPConnection
from http.server import HTTPServer
import json
from pathlib import Path
import sys
import threading
import zlib

out = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(out))
from _vea import make_transport, maker
from _vea.maker import rules
from api.file import handler as files
from api.make import handler as tools


def serve(kind):
    server = HTTPServer(('127.0.0.1', 0), kind)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def send(server, body, mime='application/json', method='POST', **headers):
    client = HTTPConnection('127.0.0.1', server.server_port, timeout=5)
    client.request(method, '/', body, {'Content-Type': mime, **headers})
    answer = client.getresponse()
    raw = answer.read()
    client.close()
    return answer, raw


def call(name, **arguments):
    answer, raw = send(mcp, json.dumps(dict(jsonrpc='2.0', id=1, method='tools/call', params=dict(name=name, arguments=arguments))))
    assert answer.status == 200
    result = json.loads(raw)['result']
    return result['isError'], result['content'][0]['text']


mcp, download = serve(tools), serve(files)
listed = json.loads(send(mcp, json.dumps(dict(jsonrpc='2.0', id=1, method='tools/list')))[1])['result']['tools']
assert [t['name'] for t in listed] == ['vea_start', 'vea_make', 'vea_revise', 'vea_agent']
assert send(mcp, json.dumps(dict(jsonrpc='2.0', method='notifications/initialized')))[0].status == 202
public = out / 'public' if (out / 'public').is_dir() else out
# The connector and the public link return the same agent.
for page in (public / 'agents').glob('*.md'):
    if page.stem != 'index':
        assert call('vea_agent', agent=page.stem) == (False, page.read_text(encoding='utf8'))
assert call('vea_agent', agent='../agents')[0]
assert make_transport.INSTRUCTIONS.startswith(make_transport.PRIVACY)
for tool in listed:
    if tool['name'] in ('vea_make', 'vea_revise'):
        assert 'anyone with the link' in tool['description'] and 'no built-in expiry' in tool['description']
page_text = (public / 'buat.html').read_text(encoding='utf8')
assert page_text.index('Siapa pun yang punya tautan') < page_text.index('data-copy="minta-')
assert page_text.index('tanpa batas waktu bawaan') < page_text.index('id="alamat"')
assert 'Untuk data rahasia, pakai cara di bawah' not in page_text
for skill in rules.names():
    failed, text = call('vea_make', skill=skill, spec=rules.example(skill))
    made = json.loads(text)
    assert not failed and 'expires' not in made
    page, key = made['file'].split('#')
    assert page == 'https://vea.manef.dev/file' and len(key) < 1200, len(key)
    answer, raw = send(download, key, 'text/plain')
    # The link gives back the same bytes as the example on /buat.
    assert answer.status == 200 and raw == next((public / 'contoh').glob(skill + '.*')).read_bytes()
    assert made['filename'] in answer.getheader('Content-Disposition') and answer.getheader('Content-Type') == 'application/octet-stream'
    assert answer.getheader('Cache-Control') == 'no-store'
    for at in range(0, len(key), 7):
        changed = key[:at] + ('A' if key[at] != 'A' else 'B') + key[at + 1:]
        assert make_transport.unseal(changed) != make_transport.unseal(key) or at == len(key) - 1
        assert make_transport.unseal(changed) is None or at == len(key) - 1
    assert make_transport.unseal(key[:-4]) is None and make_transport.unseal(key + 'AAAA') is None
    if skill == 'invoice':
        failed, text = call('vea_revise', id=made['file'], changes={'items[0].quantity': 3})
        assert not failed and json.loads(text)['sha256'] != made['sha256']
        assert call('vea_revise', id=made['file'][:-9], changes={'items[0].quantity': 3})[0]
        assert call('vea_make', skill=skill, spec={})[0]
# A link must keep working after an update, so this key never changes.
KEPT = '1ePmizoJ-i4aHu041PMRCUosycxMVshOLMzOUamMB5lAMiw'
assert make_transport.unseal(KEPT) == ('invoice', {'notes': 'Terima kasih'}), 'Existing links would break'
bomb = zlib.compressobj(9, zlib.DEFLATED, 15, 9, zdict=make_transport.WORDS)
bomb = '1' + base64.urlsafe_b64encode(bomb.compress(b'["invoice",{"notes":"' + b' ' * 9_000_000 + b'"}]') + bomb.flush()).decode().rstrip('=')
for body, status in ((bomb, 400), ('', 400), ('1', 400), ('é', 400), (KEPT, 422), ('1' * 300_000, 413)):
    assert send(download, body.encode(), 'text/plain')[0].status == status, (body[:20], status)
for server in (mcp, download):
    assert send(server, None, method='GET')[0].status == 405
    assert send(server, '{}', Origin='https://example.invalid')[0].status == 403
assert send(mcp, '{}', 'text/plain')[0].status == 415 and send(mcp, '{')[0].status == 400
html = (public / 'file.html').read_text(encoding='utf8')
assert '%%' not in html and 'noindex' in html and "'sandbox'" in html and 'allow-scripts' not in html and 'allow-same-origin' not in html
mcp.shutdown(), download.shutdown()
print('File-making functions checked')
