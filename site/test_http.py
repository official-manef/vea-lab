"""Exercise the deployment export offline with python3 site/test_http.py PATH."""
import json
import sys
import threading
from http.client import HTTPConnection
from http.server import HTTPServer
sys.path.insert(0,sys.argv[1])
from api.mcp import handler

def check_get(path):
    client=HTTPConnection('127.0.0.1',server.server_port,timeout=3)
    client.request('GET',path)
    res=client.getresponse()
    assert res.status==405 and res.getheader('Allow')=='POST'
    assert res.read()==b''
    client.close()

def request(message,expected=200,**headers):
    client=HTTPConnection('127.0.0.1',server.server_port,timeout=3)
    client.request('POST','/api/mcp',json.dumps(message),{'Content-Type':'application/json',**headers})
    res=client.getresponse()
    assert res.status==expected
    body=res.read()
    client.close()
    return json.loads(body) if body else None

with HTTPServer(('127.0.0.1',0),handler) as server:
    thread=threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    check_get('/api/mcp')
    base={'jsonrpc':'2.0','id':1}
    assert request(dict(base,method='initialize'))['result']['serverInfo']['version']=='3.3.0'
    request(dict(jsonrpc='2.0',method='notifications/initialized'),202)
    assert len(request(dict(base,method='tools/list'))['result']['tools'])==6
    request(dict(base,method='ping'),403,Origin='https://example.invalid')
    request(dict(base,method='ping'),400,**{'MCP-Protocol-Version':'bad'})
    for name,args,fail in [('vea_info',{'skill':'vea-code-ui'},False),
                           ('vea_load',{'skill':'memory'},True),('vea_load',{'skill':'vea-video-clip'},False),
                           ('vea_plan',{'recipe':'video'},False),('vea_agent',{'agent':'seo'},False),('vea_agent',{'agent':'../x'},True),('vea_plan',{'allow_memory':True},True)]:
        result=request(dict(base,method='tools/call',params={'name':name,'arguments':args}))['result']
        assert result['isError']==fail
    for skill in ('video-motion', 'video-product'):
        def motion(mode):
            args={'skill':skill,'mode':mode}
            data=request(dict(base,method='tools/call',params={'name':'vea_load','arguments':args}))['result']
            assert not data['isError']
            return data['content'][0]['text']
        brief, guided=motion('creative'), motion('guided')
        assert brief==motion('frontier') and 0<len(brief.split())<=22
        assert brief not in guided and guided.count('\n1. ')==1 and '**Check the result.**' in guided
    server.shutdown()
    print('HTTP checks passed')

from api.compact import handler as compact
with HTTPServer(('127.0.0.1',0),compact) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    check_get('/api/compact')
    assert [x['name'] for x in request(dict(base,method='tools/list'))['result']['tools']]==['search','execute']
    for args,fail in [({'recipe':'video','window':2000},False),({'recipe':'website','checks_only':True},False),({'skills':['memory']},True),({'code':'no'},True)]:
        assert request(dict(base,method='tools/call',params={'name':'execute','arguments':args}))['result']['isError']==fail
    server.shutdown()
    print('Compact HTTP checks passed')
