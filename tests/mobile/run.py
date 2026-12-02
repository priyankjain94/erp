import asyncio, re, sys, time
from playwright.async_api import async_playwright
BASE = 'http://localhost:8099'; S = '/home/claude/apptest/shots/'
errs = []
async def shot(p, name): await p.wait_for_timeout(700); await p.screenshot(path=S + name + '.png')
async def login(p, phone, customer=False):
    await p.goto(BASE + '/'); await p.get_by_placeholder('10-digit mobile').wait_for(timeout=30000)
    if customer: await p.get_by_text('Customer', exact=True).click()
    await p.get_by_placeholder('10-digit mobile').fill(phone)
    await p.get_by_text('Send code on WhatsApp').click()
    await p.get_by_text(re.compile('Demo code:')).wait_for(timeout=15000)
    code = re.search(r'(\d{4,8})', await p.get_by_text(re.compile('Demo code:')).inner_text()).group(1)
    await p.get_by_placeholder('6 digits').fill(code)
    await p.get_by_text('Log in', exact=True).click()

async def main(which):
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        p = await ctx.new_page(); globals()['PAGE'] = p
        p.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:300]))
        p.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
        try:
            if which == 'staff':
                await shot(p, '00-blank') if False else None
                await p.goto(BASE + '/'); await p.get_by_placeholder('10-digit mobile').wait_for(timeout=30000); await shot(p, '01-signin')
                await login(p, '9000000004')  # Ankit, sales
                await p.get_by_text(re.compile('Good (morning|afternoon|evening)')).wait_for(timeout=20000); await shot(p, '02-today-sales')
                # Leads
                await p.goto(BASE + '/leads'); await p.get_by_text('+ Add lead').wait_for(timeout=15000); await shot(p, '03-leads')
                await p.goto(BASE + '/leads/new'); await p.get_by_text('Where did they come from?').wait_for(timeout=15000); await shot(p, '04-addlead-empty')
                await p.get_by_text('Add lead', exact=True).last.click(); await shot(p, '05-addlead-errors')
                await p.get_by_placeholder('e.g. Rohit Agrawal').fill('Kavita Joshi')
                await p.get_by_placeholder('10-digit mobile').fill('9893300111')
                await p.get_by_text('Online', exact=True).click()
                await p.get_by_text('Kitchen', exact=True).click(); await p.get_by_text('Wardrobe', exact=True).click()
                await p.get_by_placeholder('e.g. 450000').fill('550000'); await p.get_by_placeholder('e.g. Avanti Vihar').fill('Shankar Nagar')
                await p.get_by_placeholder('e.g. Handleless kitchen, moving in March').fill('Wants handleless kitchen; moving in March')
                await p.get_by_text('Tomorrow', exact=True).click()
                await shot(p, '06-addlead-filled')
                t = time.time(); await p.get_by_text('Add lead', exact=True).last.click()
                await p.get_by_text('Log call / note').wait_for(timeout=15000); print(f'add lead -> lead screen {time.time()-t:.1f}s')
                await shot(p, '07-lead-detail')
                await p.mouse.wheel(0, 900); await shot(p, '08-lead-detail-2')
                # stage move + log call
                await p.get_by_text('Contacted', exact=True).first.click(); await p.wait_for_timeout(1500)
                await p.get_by_text('Log call / note').click(); await p.get_by_placeholder('e.g. Wants handleless kitchen, site ready in March').fill('Called, visit showroom Saturday')
                await p.get_by_text('In 3 days', exact=True).last.click(); await shot(p, '09-log-call')
                await p.get_by_text('Save', exact=True).click(); await p.wait_for_timeout(2000); await shot(p, '10-after-log')
                # inbox
                await p.goto(BASE + '/leads?view=inbox'); await p.wait_for_timeout(2500); await shot(p, '11-inbox')
                # tasks
                await p.goto(BASE + '/tasks'); await p.get_by_text('+ Task').wait_for(timeout=15000); await shot(p, '12-tasks')
                await p.goto(BASE + '/tasks/new'); await p.get_by_placeholder('e.g. Collect payment cheque from Mr Sahu').fill('Send kitchen catalogue to Kavita')
                await p.get_by_text('Give task').click(); await p.wait_for_timeout(2500); await shot(p, '13-task-created')
                await p.goto(BASE + '/tasks'); await p.wait_for_timeout(2500); await p.get_by_text('Given by me').click(); await p.wait_for_timeout(800); await shot(p, '13b-tasks-given'); await p.get_by_text('For me').click(); await p.wait_for_timeout(500); rows = p.get_by_text('Send kitchen catalogue to Kavita'); await rows.first.click(); await p.get_by_text('Mark done').first.wait_for(timeout=10000); await shot(p, '14-task-detail')
                await p.get_by_text('Mark done').first.click(); await p.get_by_text('Mark done').last.click(); await p.wait_for_timeout(2500); await shot(p, '15-task-done')
                await p.goto(BASE + '/more'); await p.wait_for_timeout(2500); await shot(p, '16-more')
            if which == 'pm':
                await login(p, '9000000003')  # Vikram, PM
                await p.get_by_text(re.compile('Good (morning|afternoon|evening)')).wait_for(timeout=20000); await shot(p, '20-today-pm')
                await p.goto(BASE + '/projects'); await p.get_by_text('+ New').wait_for(timeout=15000); await shot(p, '21-projects')
                await p.get_by_text(re.compile(r'^[1-9]\d* items? · at (?!Survey)')).first.click(); await p.get_by_text('Call client').wait_for(timeout=10000); await shot(p, '22-project')
                await p.mouse.wheel(0, 700); await shot(p, '23-project-2')
                await p.get_by_text(re.compile('^(Kitchen|Wardrobe|TV unit) · ')).first.click(); await p.wait_for_timeout(2000); await shot(p, '24-item')
                await p.goto(BASE + '/projects/new'); await p.get_by_text('Scope of work').wait_for(timeout=15000); await shot(p, '25-newproject')
                await p.get_by_text('Direct order (no won lead)').count()
                await p.get_by_placeholder('Flat / house, society, area').fill('B-14, Avanti Vihar, Raipur')
                fields = p.locator('input')
                await p.get_by_text('Client name').locator('..').locator('input').fill('Sunil Agrawal') if await p.get_by_text('Client name').count() else None
                await shot(p, '26-newproject-partial')
            if which == 'install':
                await login(p, '9000000012')  # Ravi, installer
                await p.get_by_text(re.compile('Good (morning|afternoon|evening)')).wait_for(timeout=20000); await shot(p, '30-today-installer')
                await p.goto(BASE + '/projects'); await p.wait_for_timeout(2500); await shot(p, '31-installer-projects')
            if which == 'customer':
                await login(p, '9827890116', customer=True)
                await p.get_by_text(re.compile('^Hello ')).wait_for(timeout=20000); await shot(p, '40-customer')
                await p.mouse.wheel(0, 800); await shot(p, '41-customer-2')
                await p.mouse.wheel(0, 900); await shot(p, '42-customer-3')

        except Exception as e:
            await p.screenshot(path=S + 'fail-' + which + '.png'); print('FAILED', which, str(e).split(chr(10))[0][:200])
        print('errors:', [e for e in errs if 'favicon' not in e][:12])
        await b.close()
async def safe(which):
    try: await main(which)
    except Exception as e:
        try: await PAGE.screenshot(path=S + 'fail-' + which + '.png')
        except Exception: pass
        print('FAILED', which, str(e).split('\n')[0][:200]); print('errors:', errs[:8])
asyncio.run(safe(sys.argv[1]))
