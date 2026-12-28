# v1.19 Orders: upload a floor plan, fill the form, the order gets its code, the proposal arrives, the hub shows files, quotation, versions.
# Needs the API on :8090 with ANTHROPIC_BASE_URL pointing at a Claude stand-in (see work/mockclaude.mjs) and the test plan.
import asyncio, re, sys
from h2 import *
PLAN = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/mms-platform/apps/api/test/fixtures/floor-plan.pdf'
async def main():
    async with async_playwright() as pw:
        b = await launch(pw); p = await new_page(b)
        await p.goto(BASE + '/'); await p.wait_for_timeout(1200)
        await p.get_by_placeholder('10-digit mobile').fill('9000000001'); await p.get_by_role('button', name='Send OTP on WhatsApp').click(); await p.wait_for_timeout(700)
        c = re.search(r'(\d{4})', await p.locator('.banner.warn').inner_text()).group(1)
        await p.locator('input[maxlength="8"]').fill(c); await p.get_by_role('button', name='Log in').click(); await p.wait_for_timeout(1800)
        # Claude is off by default since v1.24: the owner switches auto-read on first
        tok = login('9000000001'); print('claude on:', api('PUT', '/settings/proposal-rates', {'ai': True}, tok)['rates']['ai'])
        await p.goto(BASE + '/#orders'); await p.reload(); await p.wait_for_timeout(1800)
        print('nav has Orders:', await p.locator('.rail nav button', has_text='Orders').count())
        await p.screenshot(path='/tmp/o1_empty.png')
        await p.get_by_role('button', name='New order').click(); await p.wait_for_timeout(400)
        print('create disabled before plan:', await p.get_by_role('button', name='Create order').is_disabled())
        await p.locator('.sheet input[type=file]').set_input_files(PLAN); await p.wait_for_timeout(1200)
        await p.get_by_placeholder('e.g. Rohit Sharma').fill('Rohit Sharma')
        await p.get_by_placeholder('10-digit number').fill('9811188001')
        await p.get_by_role('radio', name=re.compile('Auto-read with Claude')).click(); await p.wait_for_timeout(200)
        await p.locator('.sheet select').nth(1).select_option(label='9 ft (2700)')
        await p.get_by_placeholder(re.compile('Master bedroom, kids room')).fill('Master bedroom, kids room')
        await p.screenshot(path='/tmp/o2_form.png')
        await p.get_by_role('button', name='Create order').click(); await p.wait_for_timeout(2500)
        code = (await p.locator('.drawer h2.mono').inner_text()).strip(); print('order code:', code, '| hash:', await p.evaluate('location.hash'))
        await p.screenshot(path='/tmp/o3_designing.png')
        for i in range(40):
            await p.wait_for_timeout(3000)
            if await p.locator('.drawer a', has_text='Proposal PDF').count(): break
        print('ready after ~%ds' % ((i + 1) * 3))
        print('files:', [await x.inner_text() for x in await p.locator('.drawer .panel').first.locator('a.btn').all()])
        print('quote:', (await p.locator('.drawer .panel').first.inner_text()).split('Quotation')[1][:60].replace('\n', ' ') if 'Quotation' in await p.locator('.drawer .panel').first.inner_text() else 'none')
        await p.screenshot(path='/tmp/o4_ready.png', full_page=True)
        href = await p.locator('.drawer a', has_text='Proposal PDF').get_attribute('href')
        r = await p.request.get(BASE + href); print('pdf:', r.status, r.headers.get('content-type'), len(await r.body()))
        await p.locator('.drawer').get_by_role('button', name='Show quotation lines').click(); await p.wait_for_timeout(300)
        await p.locator('.drawer textarea').fill('Use light oak in the master and add a dressing mirror'); await p.get_by_role('button', name='Make V2 with Claude').click(); await p.wait_for_timeout(2000)
        await p.screenshot(path='/tmp/o5_v2.png', full_page=True)
        for i in range(40):
            await p.wait_for_timeout(3000)
            if await p.locator('.drawer h3', has_text=re.compile('^V2.*Ready')).count(): break
        print('versions:', [ (await h.inner_text()).replace('\n',' ') for h in await p.locator('.drawer .panel > .inline > h3').all()])
        await p.get_by_role('button', name='Close').first.click(); await p.wait_for_timeout(500)
        await p.screenshot(path='/tmp/o6_list.png')
        print('list row:', (await p.locator('tbody tr', has_text=code).inner_text()).replace('\n', ' | '))
        # lead carries the order code
        await p.goto(BASE + '/#pipeline'); await p.wait_for_timeout(800)
        await p.get_by_placeholder('Search name, phone, partner').fill('Rohit Sharma'); await p.wait_for_timeout(400)
        await p.locator('.card', has_text='Rohit Sharma').first.click(); await p.wait_for_timeout(600)
        print('lead shows order:', await p.locator('.drawer .pill', has_text=code).count())
        await p.locator('.drawer .pill', has_text=code).click(); await p.wait_for_timeout(1200)
        print('opened order from lead:', await p.locator('.drawer h2.mono', has_text=code).count())
        # mobile width
        m = await new_page(b, 390, 844); await m.goto(BASE + '/'); await m.wait_for_timeout(300)
        print('errors:', p.errs)
        print('claude off again:', api('PUT', '/settings/proposal-rates', {'ai': False}, tok)['rates']['ai'] is False)
        await b.close()
asyncio.run(main())
