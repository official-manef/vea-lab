"""Optional external browser QA in a disposable Playwright environment."""
from playwright.sync_api import sync_playwright
import sys

url=sys.argv[1]
errors=[]
with sync_playwright() as runner:
    b=runner.chromium.launch()
    for w in [320,375,768,820,1024,1366]:
        page=b.new_page(viewport={'width':w,'height':850},has_touch=w<800,reduced_motion='reduce')
        page.set_default_timeout(3500)
        page.on('pageerror',lambda e:errors.append(str(e)))
        def verify():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,page.url)
            assert not errors,errors
        def click(q):
            page.locator(q).first.click()
        page.goto(url)
        verify()
        print(w,'task',page.locator('#pick' if w<=800 else '.choice').first.bounding_box()['y'],flush=True)
        assert page.locator('.step').count()==9
        click('#id')
        assert 'pendaftaran' in page.inner_text('#brief')
        click('#next')
        assert 'Requirements' in page.inner_text('#cursor')
        click('#example')
        assert page.locator('blockquote').count()==1
        click('#steps')
        page.locator('.step summary').first.focus()
        page.keyboard.press('Enter')
        page.wait_for_selector('.step[open]')
        verify()
        if w<=800:
            page.select_option('#pick','video')
        else:
            click('.choice[href="#planner/video"]')
        page.wait_for_selector('[data-key="vea-video-audit"]')
        assert page.locator('[data-key="vea-video-voice"]').count()==0
        click('#edit')
        verify()
        if w==375:
            page.route('**/api/mcp',lambda route:route.abort())
            click('#submit')
            page.get_by_text('The planner is unavailable.',exact=False).wait_for()
            assert page.locator('#submit').is_enabled()
            page.unroute('**/api/mcp')
        click('#theme')
        click('nav a[href="#skills"]')
        page.wait_for_selector('#query')
        assert page.locator('.catalog details').count()==48
        page.fill('#query','vea-code-ui')
        assert page.locator('.catalog details').count()==1
        click('.catalog summary')
        click('[data-add]')
        verify()
        page.fill('#query','impossible-query-xyz')
        assert 'No matching' in page.inner_text('#catalog')
        click('#clear')
        page.select_option('#pack','education')
        assert page.locator('.catalog details').count()==2
        click('.catalog summary')
        click('[data-add]')
        assert page.locator('[data-remove]').count()==2
        verify()
        click('nav a[href="#results"]')
        page.wait_for_selector('#chart')
        assert page.locator('#rona').count()==1
        rows=page.locator('#rona tbody tr:has(td)')
        assert rows.count()==4
        for row,expected in zip(rows.all(),[
            ('32,945','108.28 s'),('30,829','−6.4%','82.67 s','−23.7%'),
            ('35,179','118.25 s'),('37,816','+7.5%','108.76 s','−8.0%')
        ]):
            assert all(value in row.inner_text() for value in expected)
        click('#rona summary')
        assert '20,631 + 17,185 = 37,816' in page.inner_text('#rona details')
        assert not page.locator('#rona a, #rona iframe').count()
        verify()
        for col in range(4):
            click('[data-m="%d"]'%col)
            assert page.locator('.metricrow').count()==5
        click('.faq:has(table) summary')
        assert page.locator('.faq tbody tr').count()==13
        verify()
        click('nav a[href="#setup"]')
        page.wait_for_selector('h2')
        verify()
        page.close()
    b.close()
print('All browser checks passed')
