import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [name, saveFile, out] = process.argv.slice(2);
assert(/^[a-zA-Z0-9_-]+$/.test(name) && saveFile && out && !fs.existsSync(out));
const origin = 'http://127.0.0.1:4190';
const root = `dist/${name}/tidelands-local`;
const key = 'tidelands-save-v1';
const digest = data => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(fs.readFileSync(`dist/${name}.json`));
assert.equal(digest(fs.readFileSync(`dist/${name}.zip`)), manifest.archiveSha256);
for (const [file, record] of Object.entries(manifest.files)) {
  assert.equal(digest(fs.readFileSync(`${root}/${file}`)), record.sha256, file);
}
const historical = fs.readFileSync(saveFile, 'utf8');
const savedCampaign = JSON.parse(historical);
assert.equal(savedCampaign.quest, 6);
const malformed = '{"version":';
const cases = [['blank', null], ['malformed', malformed], ['ordinary', historical]];
const report = {archiveSha256: manifest.archiveSha256, sourceSaveSha256: digest(historical), cases: []};
fs.mkdirSync(out, {recursive: true});
const {chromium} = await import(process.env.PLAYWRIGHT_PACKAGE ?? 'playwright');
const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chromium', headless: true, args: ['--use-angle=metal']});
try {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    for (const [kind, seed] of cases) {
      const touch = width === 390;
      const storageState = {cookies: [], origins: [{origin, localStorage: seed === null ? [] : [{name: key, value: seed}]}]};
      const context = await browser.newContext({viewport: {width, height}, hasTouch: touch, isMobile: touch, storageState});
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const ready = () => page.waitForFunction(() => !document.querySelector('#start-button').disabled);
        const stored = () => page.evaluate(key => localStorage.getItem(key), key);
        const status = () => page.locator('#load-status').textContent();
        const start = page.locator('#start-button');
        const activate = locator => touch ? locator.tap() : locator.click();
        await page.goto(`${origin}/${root}/`);
        await ready();
        assert(await stored() === seed, `loading the title wrote the ${kind} save at width ${width}`);
        assert.equal(await start.textContent(), kind === 'ordinary' ? '继续旅程' : '开始旅程');
        if (kind === 'malformed') assert.match(await status(), /旧存档未能读取/);
        await page.reload();
        await ready();
        assert(await stored() === seed, `reloading the title wrote the ${kind} save at width ${width}`);

        let renderLossPreserved = null;
        let activeExitSaved = null;
        if (kind === 'malformed') {
          await page.locator('#world').evaluate(canvas => {
            canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
          });
          await page.getByRole('button', {name: '重新加载', exact: true}).waitFor();
          assert(await stored() === seed, 'WebGL interruption at the title overwrote the unreadable save');
          renderLossPreserved = true;
        }
        if (kind === 'ordinary') {
          await activate(start);
          if (touch) {
            const stick = await page.locator('#joystick').boundingBox();
            const finger = {id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 2};
            const cdp = await context.newCDPSession(page);
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [finger]});
            try {
              await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{...finger, y: finger.y - 32}]});
              await page.waitForTimeout(1050);
            } finally {
              await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
              await cdp.detach();
            }
          } else {
            await page.keyboard.down('w');
            try { await page.waitForTimeout(1050); } finally { await page.keyboard.up('w'); }
          }
          // Exit from live play without clicking Save. The usual page lifecycle must preserve progress.
          await page.reload();
          await ready();
          const state = JSON.parse(await stored());
          assert(Math.hypot(state.player.x - savedCampaign.player.x, state.player.z - savedCampaign.player.z) > 2);
          for (const field of ['quest', 'buildings', 'inventory', 'kills']) assert.deepEqual(state[field], savedCampaign[field], field);
          activeExitSaved = true;
        }
        assert.deepEqual(errors, []);
        report.cases.push({width, height, kind, titleReloadPreserved: true, renderLossPreserved, activeExitSaved});
      } finally {
        await context.close();
      }
    }
  }
  report.complete = true;
} finally {
  await browser.close();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
}
console.log(JSON.stringify(report));
