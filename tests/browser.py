"""Offline browser acceptance for the shipped file. Run with Python Playwright."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / 'index.html').as_uri()
OUT = ROOT / 'test-results'
OUT.mkdir(exist_ok=True)
errors = []


def open_game(browser, width, height, touch=False):
    tab = browser.new_page(viewport=dict(width=width, height=height),
                           is_mobile=touch, has_touch=touch, offline=True)
    tab.on('pageerror', lambda error: errors.append(str(error)))
    tab.on('console', lambda msg: errors.append(msg.text[:600]) if msg.type == 'error' else None)
    tab.on('request', lambda req: errors.append(req.url) if req.url.startswith('http') else None)
    tab.goto(URL)
    tab.wait_for_selector('#start')
    return tab


def capture(tab, name):
    tab.screenshot(path=OUT / (name + '.png'))


def before_bundle(browser):
    # A slow connection can deliver the menu markup before the embedded game.
    p = browser.new_page(offline=True)
    p.set_content((ROOT / 'index.html').read_text(encoding='utf-8').split('<script>', 1)[0])
    assert p.locator('#boot').is_visible()
    assert p.locator('#start').is_hidden()
    p.context.close()
    print('Loading screen passed')


def desktop(browser):
    p = open_game(browser, 1366, 768)
    capture(p, 'menu')
    p.click('#settings')
    p.click('#quality-high')
    p.click('#toggle-mouse')
    p.click('#close')
    p.click('[data-level="1"]')
    p.keyboard.press('Enter')
    p.wait_for_selector('#hud')
    assert p.inner_text('#clock') == '00:00.000'
    p.mouse.move(680, 495)
    p.mouse.down()
    p.wait_for_function("document.querySelector('#clock').textContent>'00:01.000'")
    p.mouse.up()
    capture(p, 'ride')
    p.keyboard.press('p')
    stamp = p.inner_text('#clock')
    p.wait_for_timeout(300)
    assert p.inner_text('#clock') == stamp
    p.click('#pausedSettings')
    p.click('#toggle-mouse')
    p.click('#close')
    p.click('#resume')
    p.keyboard.press('r')
    assert p.inner_text('#clock') == '00:00.000'
    p.keyboard.down('w')
    p.wait_for_function("document.querySelector('#remaining').textContent!='6.00 KM'")
    p.keyboard.up('w')
    p.keyboard.press('Escape')
    p.click('#leave')
    p.click('#guide')
    p.click('#close')
    p.click('#records')
    p.click('#close')
    p.context.close()
    print('Desktop input and pause passed')


def course(browser):
    p = open_game(browser, 720, 420)
    # Advance animation timestamps only. Use the release input, physics,
    # renderer and local storage for a complete rally and practice run.
    p.add_init_script("""
      const schedule=window.requestAnimationFrame.bind(window)
      let scheduled=0
      window.requestAnimationFrame=cb=>schedule(t=>{
        scheduled=Math.max(t,scheduled+236)
        cb(scheduled)
      })
    """)
    p.reload()
    p.click('#ghost')
    p.click('#start')
    p.wait_for_selector('#hud')
    p.keyboard.down('w')
    for i in range(2, 8):
        p.wait_for_function("n=>document.getElementById('stageNum').textContent==='SS 0'+n",
                            arg=i, timeout=115000)
        print('Reached sector', i)
        if i == 4:
            capture(p, 'hairpin')
    p.wait_for_selector('#again', timeout=95000)
    p.keyboard.up('w')
    first = p.inner_text('.finalTime')
    print('Full race completed', first)
    assert p.evaluate("document.querySelector('#dialog').scrollHeight <= document.querySelector('#dialog').clientHeight+1")
    capture(p, 'finish')
    p.click('#leave')
    p.reload()
    p.wait_for_selector('#start')
    assert p.inner_text('#best') == first
    assert p.get_attribute('#ghost', 'aria-pressed') == 'true'
    p.click('#start')
    p.wait_for_selector('#hud')
    p.keyboard.down('w')
    p.wait_for_function("document.getElementById('clock').textContent>='00:01.000'")
    p.keyboard.up('w')
    p.wait_for_function("""()=>{let gap=document.getElementById('ghostGap').textContent
        return gap.includes('前方') && parseInt(gap.split('方 ')[1])>=4}""")
    capture(p, 'ghost')
    p.keyboard.press('p')
    p.click('#leave')
    p.click('#practice')
    p.click('[data-level="0"]')
    p.click('#start')
    p.wait_for_selector('#hud')
    p.keyboard.down('w')
    p.wait_for_selector('#continue', timeout=100000)
    p.keyboard.up('w')
    print('Practice completed', p.inner_text('.finalTime'))
    p.click('#continue')
    p.wait_for_selector('#hud')
    p.wait_for_function("document.getElementById('stageNum').textContent==='SS 02'")
    assert p.inner_text('#clock') == '00:00.000'
    p.context.close()


def mobile(browser):
    p = open_game(browser, 390, 844, touch=True)
    capture(p, 'portrait')
    p.tap('#practice')
    p.tap('#sectorName')
    p.tap('#section-2')
    p.tap('[data-level="0"]')
    p.tap('#start')
    p.wait_for_selector('#hud')
    capture(p, 'portrait-ride')
    p.set_viewport_size({'width': 844, 'height': 390})
    p.wait_for_timeout(400)
    session = p.context.new_cdp_session(p)

    def coords(name, index):
        box = p.locator('[data-bind="' + name + '"]').bounding_box()
        return dict(x=box['x'] + box['width'] / 2, y=box['y'] + box['height'] / 2, id=index)

    def touch(mode, targets):
        session.send('Input.dispatchTouchEvent', dict(type=mode, touchPoints=targets))

    gas, right = coords('gas', 1), coords('right', 2)
    touch('touchStart', [gas])
    p.wait_for_function("document.querySelector('#remaining').textContent!='0.85 KM'")
    touch('touchStart', [gas, right])
    p.wait_for_timeout(300)
    assert p.locator('#touch button.down').count() == 2
    capture(p, 'landscape-ride')
    touch('touchEnd', [])
    p.wait_for_timeout(350)
    assert p.locator('#touch button.down').count() == 0
    p.tap('#pause')
    p.tap('#restart')
    assert p.inner_text('#clock') == '00:00.000'
    p.tap('#pause')
    p.tap('#leave')
    p.wait_for_selector('#start')
    p.context.close()
    print('Multi-touch passed')


with sync_playwright() as pw:
    browser = pw.chromium.launch(args=['--enable-unsafe-swiftshader', '--mute-audio'])
    before_bundle(browser)
    desktop(browser)
    mobile(browser)
    course(browser)
    browser.close()
assert not errors, errors
print('Browser acceptance passed offline')
