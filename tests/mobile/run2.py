import asyncio, re, time
from playwright.async_api import async_playwright
BASE='http://localhost:8099'; S='/home/claude/apptest/shots/'
exec(open('/home/claude/apptest/run.py').read().split("async def main")[0].split("errs = []")[1])
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(); ctx = await b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        p = await ctx.new_page(); errs=[]; p.on('pageerror', lambda e: errs.append(str(e)[:200]))
        try:
            await login(p, '9000000001')  # Owner
            await p.get_by_text(re.compile('Good (morning|afternoon|evening)')).wait_for(timeout=20000)
            await p.goto(BASE + '/projects/new'); await p.get_by_text('Scope of work').wait_for(timeout=15000)
            inputs = p.locator('input, textarea')
            await p.get_by_label('Client name').fill('Sunil Agrawal'); await p.get_by_label('Client mobile').fill('9893377001')
            await p.get_by_placeholder('Flat / house, society, area').fill('B-14, Avanti Vihar, Raipur'); await p.get_by_placeholder('e.g. 450000').fill('620000')
            await p.get_by_text('+ Kitchen', exact=True).click()
            await p.get_by_text('Master bedroom', exact=True).click(); await p.get_by_text('+ Wardrobe', exact=True).click()
            await p.screenshot(path=S+'27-newproject-filled.png', full_page=True)
            t=time.time(); await p.get_by_text('Create project', exact=True).click()
            await p.get_by_text('Call client').wait_for(timeout=20000); print(f'project created and opened in {time.time()-t:.1f}s')
            await p.wait_for_timeout(800); await p.screenshot(path=S+'28-project-created.png')
            print('page has customer:', await p.get_by_text('Sunil Agrawal').count() > 0)
            # customer approval
            await ctx.clear_cookies(); await p.evaluate('localStorage.clear()')
            await login(p, '9827890116', customer=True)
            await p.get_by_text(re.compile('^Hello ')).wait_for(timeout=20000)
            n0 = await p.get_by_text('Approve', exact=True).count()
            await p.get_by_text('Approve', exact=True).first.click(); await p.wait_for_timeout(3000)
            n1 = await p.get_by_text('Approve', exact=True).count()
            print('approve buttons before/after:', n0, n1)
            await p.screenshot(path=S+'43-customer-after-approve.png')
        except Exception as e:
            await p.screenshot(path=S+'fail-run2.png'); print('FAILED', str(e).split('\n')[0][:200])
        print('errors', errs[:5]); await b.close()
asyncio.run(main())
