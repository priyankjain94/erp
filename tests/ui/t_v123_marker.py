# v1.23: free mode. New order → mark the walls on the plan → code designs, draws, prices (no Claude key on the server).
import asyncio, re, sys
from h2 import *
PLAN = '/home/claude/mms-platform/apps/api/test/fixtures/floor-plan.pdf'
async def login(p):
    await p.goto(BASE + '/'); await p.wait_for_timeout(1200)
    await p.get_by_placeholder('10-digit mobile').fill('9000000001'); await p.get_by_role('button', name='Send OTP on WhatsApp').click(); await p.wait_for_timeout(700)
    c = re.search(r'(\d{4})', await p.locator('.banner.warn').inner_text()).group(1)
    await p.locator('input[maxlength="8"]').fill(c); await p.get_by_role('button', name='Log in').click(); await p.wait_for_timeout(1800)
async def tap(p, x, y):   # plan px → screen
    svg = p.locator('.mk-plan svg'); b = await svg.bounding_box(); vb = (await svg.get_attribute('viewBox')).split()
    await p.mouse.click(b['x'] + x / float(vb[2]) * b['width'], b['y'] + y / float(vb[3]) * b['height']); await p.wait_for_timeout(200)
async def main():
    async with async_playwright() as pw:
        b = await launch(pw); p = await new_page(b, 1440, 900); await login(p)
        await p.goto(BASE + '/#orders'); await p.wait_for_timeout(800)
        await p.get_by_role('button', name='New order').click(); await p.wait_for_timeout(300)
        await p.locator('.sheet input[type=file]').set_input_files(PLAN); await p.wait_for_timeout(1000)
        await p.get_by_placeholder('e.g. Rohit Sharma').fill('Meera Verma'); await p.get_by_placeholder('10-digit number').fill('9811188002')
        await p.screenshot(path='/tmp/m1_new.png')
        await p.get_by_role('button', name='Create order').click(); await p.wait_for_timeout(3500)
        print('marker open:', await p.locator('.marker').count())
        await p.get_by_role('button', name='Add room').click(); await p.wait_for_timeout(300)
        await tap(p, 204.7, 204.7); await p.screenshot(path='/tmp/m2_prompt.png'); await tap(p, 634.6, 206); await tap(p, 420, 420)
        await p.keyboard.type('4200'); await p.wait_for_timeout(200)
        await p.get_by_role('button', name='Add room').click(); await tap(p, 965, 204.7); await tap(p, 658, 204.7); await tap(p, 800, 400); await p.keyboard.type('3000')
        await p.wait_for_timeout(300); await p.screenshot(path='/tmp/m3_marked.png')
        print('foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        await p.get_by_role('button', name='Design and draw').click()
        for i in range(40):
            await p.wait_for_timeout(2000)
            if await p.locator('.drawer a', has_text='Proposal PDF').count(): break
        print('ready after ~%ds' % ((i + 1) * 2 + 0))
        await p.wait_for_timeout(500); await p.screenshot(path='/tmp/m4_ready.png')
        print('version:', (await p.locator('.jsec .panel').first.inner_text())[:260].replace('\n', ' | '))
        href = await p.locator('.drawer a', has_text='Proposal PDF').get_attribute('href'); r = await p.request.get(BASE + href); open('/tmp/m_out.pdf', 'wb').write(await r.body()); print('pdf', r.status, len(await r.body()))
        # change by marking: marks come back
        await p.get_by_role('button', name=re.compile('change the walls')).click(); await p.wait_for_timeout(2500)
        print('rooms prefilled:', await p.locator('.mk-room').count()); await p.keyboard.press('Escape'); await p.wait_for_timeout(500); await p.screenshot(path='/tmp/m_esc.png')
        m = await new_page(b, 390, 844); await login(m); code = (await p.locator('.drawer h2.mono').inner_text()).strip()
        await m.goto(BASE + f'/#orders/{code}'); await m.wait_for_timeout(1500); await m.locator('.jstep').nth(1).click(); await m.wait_for_timeout(300); await m.get_by_role('button', name=re.compile('change the walls')).click(); await m.wait_for_timeout(2500); await m.screenshot(path='/tmp/m5_mobile.png')
        print('errors:', [e for e in p.errs if 'ERR_FAILED' not in e and '401' not in e])
        await b.close()
asyncio.run(main())
