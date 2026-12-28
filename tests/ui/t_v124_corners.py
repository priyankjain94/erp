# v1.24: corners + cabinets by code + wardrobe library, with Claude switched off (the default). No API key on the server.
import asyncio, re, sys
from h2 import *
PLAN = '/home/claude/mms-platform/apps/api/test/fixtures/floor-plan.pdf'
OUT = '/tmp/c124'
import os; os.makedirs(OUT, exist_ok=True)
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
        print('claude card shown (should be 0):', await p.locator('.mk-modes').count())
        await p.locator('.sheet input[type=file]').set_input_files(PLAN); await p.wait_for_timeout(1000)
        await p.get_by_placeholder('e.g. Rohit Sharma').fill('Kiran Corner'); await p.get_by_placeholder('10-digit number').fill('9811188124')
        await p.screenshot(path=OUT + '/1_new.png')
        await p.get_by_role('button', name='Create order').click(); await p.wait_for_timeout(3500)
        print('marker open:', await p.locator('.marker').count())
        await p.get_by_role('button', name='Add room').click(); await p.wait_for_timeout(300)
        await tap(p, 204.7, 204.7); await tap(p, 634.6, 206); await tap(p, 420, 420)
        await p.keyboard.type('4200'); await p.wait_for_timeout(200)
        await p.get_by_role('button', name='Another wall').click(); await p.wait_for_timeout(200)
        await tap(p, 637, 209); await tap(p, 634.6, 603.9); await tap(p, 420, 400)   # first click lands a few px off the corner: it snaps onto wall A's end
        await p.keyboard.type('3900'); await p.wait_for_timeout(1500)
        await p.screenshot(path=OUT + '/2_walls.png')
        # the wardrobe height by hand: 2400 under a 10 ft ceiling, then back to following the ceiling
        hs = p.locator('.mk-f', has_text='Wardrobe height').locator('select'); print('height options:', [t.strip() for t in await hs.locator('option').all_inner_texts()])
        await p.locator('.mk-f', has_text='Ceiling height').locator('select').select_option('3050'); await p.wait_for_timeout(300); await hs.select_option('2400'); await p.wait_for_timeout(1500)
        print('height options at 10 ft:', [t.strip() for t in await hs.locator('option').all_inner_texts()])
        await p.get_by_role('button', name='Cabinets', exact=True).click(); await p.wait_for_timeout(700); print('2400:', (await p.locator('.cab-sum').inner_text()).split('\n')[1]); await p.screenshot(path=OUT + '/2b_2400.png')
        await p.get_by_role('tab', name='1 Walls').click(); await p.wait_for_timeout(300)
        await p.locator('.mk-f', has_text='Ceiling height').locator('select').select_option('2700'); await p.wait_for_timeout(600); print('height kept while it fits:', repr(await hs.input_value()))
        await hs.select_option(''); await p.wait_for_timeout(1500)
        print('corner select:', await p.locator('.mk-corner select').count(), await p.locator('.mk-corner select').input_value() if await p.locator('.mk-corner select').count() else None)
        print('notes:', [t.replace('\n', ' ') for t in await p.locator('.mk-wall .mk-note').all_inner_texts()])
        print('foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        # blind corner on wall A, then back to L
        await p.locator('.mk-corner select').select_option('B0'); await p.wait_for_timeout(1500)
        print('blind notes:', [t.replace('\n', ' ') for t in await p.locator('.mk-wall .mk-note').all_inner_texts()])
        await p.screenshot(path=OUT + '/3_blind.png')
        await p.locator('.mk-corner select').select_option('L'); await p.wait_for_timeout(1500)
        # step 2: cabinets by code
        await p.get_by_role('button', name='Cabinets', exact=True).click(); await p.wait_for_timeout(900)
        print('wall cards:', await p.locator('.cab-wall').count(), 'cabinets:', await p.locator('.wall-strip .cb').count())
        await p.screenshot(path=OUT + '/4_cabs.png')
        print('summary:', (await p.locator('.cab-sum').inner_text()).replace('\n', ' | '))
        # pick the cabinet that holds HW 21 and change its inside to HW 04 by typing the code
        cb = p.locator('.wall-strip .cb[aria-label*="HW 21"]').first; await cb.click(); await p.wait_for_timeout(300)
        print('editor:', (await p.locator('.cab-edit').inner_text()).replace('\n', ' | ')[:200])
        await p.get_by_role('button', name='Change the inside').click(); await p.wait_for_timeout(500)
        print('picker cards:', await p.locator('.mod-grid .mod-card').count())
        await p.screenshot(path=OUT + '/5_picker.png')
        await p.get_by_label('Search modules by code or contents').fill('shoe'); await p.wait_for_timeout(300); print('picker "shoe":', await p.locator('.mod-grid .mod-card').count())
        await p.get_by_label('Search modules by code or contents').fill('4'); await p.wait_for_timeout(300); await p.keyboard.press('Enter'); await p.wait_for_timeout(1500)
        print('after pick:', (await p.locator('.cab-edit').inner_text()).replace('\n', ' | ')[:120])
        print('summary:', (await p.locator('.cab-sum').inner_text()).replace('\n', ' | '))
        print('foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        await p.screenshot(path=OUT + '/6_edited.png')
        # glass on it, then keep the tray count and draw
        gl = p.get_by_role('checkbox', name='Glass shutter'); print('glass kept on HW 04:', await gl.is_checked()); await gl.uncheck(); await p.wait_for_timeout(200); await gl.check(); await p.wait_for_timeout(300)
        await p.locator('.cab-sum input[type=checkbox]').check(); await p.wait_for_timeout(1500)
        print('foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        # split a 900 in two and join back
        cb2 = p.locator('.cab-wall').nth(1).locator('.cb[aria-label*="900 mm"]').first; await cb2.click(); await p.wait_for_timeout(200)
        await p.get_by_role('button', name='Split in two').click(); await p.wait_for_timeout(1200)
        print('after split, wall B cabinets:', await p.locator('.cab-wall').nth(1).locator('.cb').count(), '| foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        await p.screenshot(path=OUT + '/7_split.png')
        await p.get_by_role('button', name='Join with next').click(); await p.wait_for_timeout(1200)
        print('after join, wall B cabinets:', await p.locator('.cab-wall').nth(1).locator('.cb').count(), '| foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        # a width that breaks the wall is explained at the wall
        await p.locator('.cab-edit input.num').fill('800'); await p.keyboard.press('Enter'); await p.wait_for_timeout(1200)
        print('warn:', [t for t in await p.locator('.cab-wall .mk-warn').all_inner_texts()])
        await p.screenshot(path=OUT + '/8_short.png')
        await p.locator('.cab-edit input.num').fill('900'); await p.keyboard.press('Enter'); await p.wait_for_timeout(1500)
        print('foot:', (await p.locator('.mk-foot').inner_text()).replace('\n', ' | '))
        await p.get_by_role('button', name='Design and draw').click()
        for i in range(40):
            await p.wait_for_timeout(2000)
            if await p.locator('.drawer a', has_text='Proposal PDF').count(): break
        print('ready after ~%ds' % ((i + 1) * 2))
        await p.wait_for_timeout(500); await p.screenshot(path=OUT + '/9_ready.png')
        await p.locator('.jsec .panel .linkbtn', has_text='Details').first.click() if await p.locator('.jsec .panel .linkbtn', has_text='Details').count() else None
        print('version:', (await p.locator('.jsec .panel').first.inner_text())[:700].replace('\n', ' | '))
        href = await p.locator('.drawer a', has_text='Proposal PDF').get_attribute('href'); r = await p.request.get(BASE + href); open(OUT + '/out.pdf', 'wb').write(await r.body()); print('pdf', r.status, len(await r.body()))
        print('claude textarea shown (should be 0):', await p.locator('.jsec textarea').count())
        # the next change starts from the picked cabinets
        await p.get_by_role('button', name='Change walls or cabinets').click(); await p.wait_for_timeout(2500)
        print('picked note:', [t.replace('\n', ' ') for t in await p.locator('.mk-room .mk-note').all_inner_texts()][-1:])
        await p.get_by_role('tab', name='2 Cabinets').click(); await p.wait_for_timeout(800)
        print('reopened HW 04 kept:', await p.locator('.wall-strip .cb[aria-label*="HW 04"]').count())
        await p.keyboard.press('Escape'); await p.wait_for_timeout(300); await p.keyboard.press('Escape'); await p.wait_for_timeout(400); print('marker closed:', await p.locator('.marker').count() == 0); await p.keyboard.press('Escape'); await p.wait_for_timeout(500)
        # library page
        await p.goto(BASE + '/#library'); await p.wait_for_timeout(1500)
        print('library cards:', await p.locator('.mod-grid .mod-card').count(), 'corner panels:', await p.locator('.lib-corners .panel').count())
        await p.screenshot(path=OUT + '/10_library.png', full_page=False)
        await p.locator('.mod-grid .mod-card').nth(20).click(); await p.wait_for_timeout(400); await p.screenshot(path=OUT + '/11_module.png'); await p.keyboard.press('Escape')
        await p.locator('.sheet .icon-btn.x').click() if await p.locator('.sheet .icon-btn.x').count() else None
        await p.get_by_placeholder('Code, e.g. 21, or words: 3 drawers, shoes').fill('locker'); await p.wait_for_timeout(300); print('library "locker":', await p.locator('.mod-grid .mod-card').count())
        # the owner's switch
        await p.goto(BASE + '/#orders'); await p.wait_for_timeout(800); await p.get_by_role('button', name='Set rates').click(); await p.wait_for_timeout(800)
        print('who reads the plan:', await p.locator('.panel select').first.input_value()); await p.screenshot(path=OUT + '/12_rates.png')
        # phone
        m = await new_page(b, 390, 844); await login(m); code = (await p.locator('table tbody tr td.mono').first.inner_text()).strip()
        await m.goto(BASE + f'/#orders/{code}'); await m.wait_for_timeout(1500); await m.locator('.jstep').nth(1).click(); await m.wait_for_timeout(300)
        await m.get_by_role('button', name='Change walls or cabinets').click(); await m.wait_for_timeout(2500); await m.screenshot(path=OUT + '/13_m_walls.png')
        await m.get_by_role('tab', name='2 Cabinets').click(); await m.wait_for_timeout(900); await m.screenshot(path=OUT + '/14_m_cabs.png')
        await m.locator('.wall-strip .cb').nth(1).click(); await m.wait_for_timeout(300); await m.screenshot(path=OUT + '/15_m_edit.png', full_page=False)
        print('errors:', [e for e in p.errs + m.errs if 'ERR_FAILED' not in e and '401' not in e])
        await b.close()
asyncio.run(main())
