# v1.22: job file journey (lead → proposal → project → production → packing → fitting → feedback → complaints), start project, assign fitter, production board, search.
import asyncio, re, sys, subprocess
from h2 import *
PLAN = '/home/claude/mms-platform/apps/api/test/fixtures/floor-plan.pdf'
def sql(q): return subprocess.run(['psql','-h','127.0.0.1','-p','5433','-U','postgres','mms_ui','-tAc',q],capture_output=True,text=True).stdout.strip()
async def login(p):
    await p.goto(BASE + '/'); await p.wait_for_timeout(1200)
    await p.get_by_placeholder('10-digit mobile').fill('9000000001'); await p.get_by_role('button', name='Send OTP on WhatsApp').click(); await p.wait_for_timeout(700)
    c = re.search(r'(\d{4})', await p.locator('.banner.warn').inner_text()).group(1)
    await p.locator('input[maxlength="8"]').fill(c); await p.get_by_role('button', name='Log in').click(); await p.wait_for_timeout(1800)
async def main():
    async with async_playwright() as pw:
        b = await launch(pw); p = await new_page(b, 1440, 900)
        await login(p)
        await p.screenshot(path='/tmp/j0_nav.png')
        print('nav groups:', [await x.inner_text() for x in await p.locator('.rail-label').all()])
        await p.goto(BASE + '/#orders'); await p.wait_for_timeout(800)
        await p.get_by_role('button', name='New order').click(); await p.wait_for_timeout(300)
        await p.locator('.sheet input[type=file]').set_input_files(PLAN); await p.wait_for_timeout(1000)
        await p.get_by_placeholder('e.g. Rohit Sharma').fill('Rohit Sharma'); await p.get_by_placeholder('10-digit number').fill('9811188001')
        await p.get_by_role('button', name='Create order').click(); await p.wait_for_timeout(3500)
        code = (await p.locator('.drawer h2.mono').inner_text()).strip(); print('order', code)
        # since v1.24 the walls are marked (no Claude): one wall, then draw
        async def tap(x, y):
            svg = p.locator('.mk-plan svg'); bb = await svg.bounding_box(); vb = (await svg.get_attribute('viewBox')).split()
            await p.mouse.click(bb['x'] + x / float(vb[2]) * bb['width'], bb['y'] + y / float(vb[3]) * bb['height']); await p.wait_for_timeout(200)
        await p.get_by_role('button', name='Add room').click(); await p.wait_for_timeout(300)
        await tap(204.7, 204.7); await tap(634.6, 206); await tap(420, 420); await p.keyboard.type('4200'); await p.wait_for_timeout(300)
        await p.get_by_role('button', name='Design and draw').click()
        for i in range(30):
            await p.wait_for_timeout(2000)
            if await p.locator('.drawer a', has_text='Proposal PDF').count(): break
        await p.screenshot(path='/tmp/j1_proposal.png')
        print('steps:', [ (await x.inner_text()).replace('\n',' | ') for x in await p.locator('.jstep').all()])
        print('opened at:', await p.locator('.jsec-h h3').inner_text())
        await p.locator('.jstep', has_text='Project').click(); await p.wait_for_timeout(300)
        await p.locator('.jsec').get_by_role('button', name='Start project').click(); await p.wait_for_timeout(400)
        await p.locator('.sheet input[placeholder="Flat, building, area, city"]').fill('Shankar Nagar, Raipur')
        await p.screenshot(path='/tmp/j2_start.png')
        await p.locator('.sheet').get_by_role('button', name='Start project').click(); await p.wait_for_timeout(2500)
        await p.screenshot(path='/tmp/j3_project.png')
        print('after start:', (await p.locator('.jsec').inner_text())[:300].replace('\n',' | '))
        # link a demo project that already has items in production, to see the later steps
        pid = sql("select project_id from items where stage in ('order','dispatch','install') group by project_id order by count(*) desc limit 1")
        sql(f"update orders set project_id = '{pid}' where code = '{code}'; update projects set order_code = '{code}' where id = '{pid}'")
        await p.reload(); await p.wait_for_timeout(1500)
        await p.goto(BASE + f'/#orders/{code}'); await p.wait_for_timeout(1800)
        await p.locator('.jstep', has_text='Production').click(); await p.wait_for_timeout(300)
        await p.screenshot(path='/tmp/j4_production.png')
        await p.locator('.jstep', has_text='Fitting').click(); await p.wait_for_timeout(300)
        await p.screenshot(path='/tmp/j5_fitting.png')
        if await p.locator('.jsec').get_by_role('button', name='Assign fitter').count():
            await p.locator('.jsec').get_by_role('button', name='Assign fitter').click(); await p.wait_for_timeout(400)
            await p.screenshot(path='/tmp/j6_assign.png')
            await p.locator('.sheet').get_by_role('button', name=re.compile('^Assign')).click(); await p.wait_for_timeout(1500)
        await p.locator('.jstep', has_text='Complaints').click(); await p.wait_for_timeout(300)
        await p.locator('.jsec').get_by_role('button', name='Log complaint').click(); await p.wait_for_timeout(300)
        await p.locator('.sheet textarea').fill('Shutter 2 on wall A not closing'); await p.locator('.sheet').get_by_role('button', name='Log complaint').click(); await p.wait_for_timeout(1500)
        await p.screenshot(path='/tmp/j7_complaints.png')
        print('complaints:', (await p.locator('.jsec').inner_text())[:200].replace('\n',' | '))
        await p.keyboard.press('Escape'); await p.wait_for_timeout(400)
        # production board
        await p.goto(BASE + '/#production'); await p.wait_for_timeout(1200)
        await p.screenshot(path='/tmp/j8_prodboard.png')
        print('prod rows:', await p.locator('tbody tr').count())
        # search
        await p.keyboard.press('Control+k'); await p.wait_for_timeout(300)
        await p.keyboard.type('88001'); await p.wait_for_timeout(300)
        print('search results:', [ (await x.inner_text()).replace('\n',' ') for x in await p.locator('.cmdk .res button').all()][:4])
        await p.screenshot(path='/tmp/j9_search.png')
        await p.keyboard.press('Enter'); await p.wait_for_timeout(1200)
        print('opened from search:', await p.locator('.drawer h2.mono').count())
        # fitter app shows the order
        await p.goto(BASE + '/#install'); await p.wait_for_timeout(1200)
        await p.screenshot(path='/tmp/j10_fitter.png')
        m = await new_page(b, 390, 844); await login(m); await m.goto(BASE + f'/#orders/{code}'); await m.wait_for_timeout(1500); await m.screenshot(path='/tmp/j11_mobile.png')
        print('errors:', [e for e in p.errs if 'ERR_FAILED' not in e and '401' not in e])
        await b.close()
asyncio.run(main())
