import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createPlatform } from '../src/platform.js'

const config = {
  platform: 'gamepush',
  projectId: 321,
  publicToken: 'test-value-!#?',
}

function setupSdk(t, { isDev = false, rejectFirstCdn = false } = {}) {
  const calls = []
  const requests = []
  const window = {}
  const document = {
    hidden: false,
    createElement(tag) {
      assert.equal(tag, 'script')
      return { remove() {} }
    },
    head: {
      append(script) {
        const url = new URL(script.src)
        requests.push(url)
        queueMicrotask(() => {
          if (rejectFirstCdn && requests.length === 1) {
            script.onerror()
          } else {
            void window[url.searchParams.get('callback')](sdk)
          }
        })
      },
    },
  }
  const ads = Object.assign(new EventEmitter(), {
    isRewardedAvailable: true,
    isFullscreenAvailable: true,
    async showFullscreen() {
      calls.push('fullscreen')
      return true
    },
  })
  const sdk = Object.assign(new EventEmitter(), {
    ads,
    isDev,
    language: 'ru-RU',
    player: { ready: Promise.resolve() },
    gameStart() { calls.push('ready') },
    gameplayStart() { calls.push('play') },
    gameplayStop() { calls.push('stop') },
  })
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  globalThis.window = window
  globalThis.document = document
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  })
  return { ads, sdk, calls, requests, document, window }
}

test('standalone and incomplete configuration make no SDK requests', async (t) => {
  const { requests } = setupSdk(t)
  const local = await createPlatform()
  const incomplete = await createPlatform({ platform: 'gamepush' })
  assert.equal(local.status, 'standalone')
  assert.equal(incomplete.status, 'missing-config')
  assert.equal(await local.rewarded(), false)
  assert.equal(await incomplete.interstitial(), false)
  assert.deepEqual(requests, [])
})

test('SDK falls back to another official endpoint and reports readiness once', async (t) => {
  const { calls, requests, window } = setupSdk(t, { rejectFirstCdn: true })
  const platform = await createPlatform(config)
  assert.equal(platform.language, 'ru')
  assert.equal(platform.status, 'gamepush')
  assert.equal(platform.canReward(), false)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].hostname, 'gamepush.com')
  assert.equal(requests[1].hostname, 's3-eu.gamepush.com')
  assert.equal(requests[1].searchParams.get('projectId'), '321')
  assert.equal(requests[1].searchParams.get('publicToken'), config.publicToken)
  assert.equal(window[requests[1].searchParams.get('callback')], undefined)
  await Promise.all([platform.ready(), platform.ready()])
  assert.deepEqual(calls, ['ready'])
  assert.equal(platform.canReward(), true)
})

test('test configuration refuses ads outside the official sandbox', async (t) => {
  const { calls } = setupSdk(t)
  const platform = await createPlatform({ ...config, testMode: true })
  await platform.ready()
  assert.equal(platform.status, 'sandbox-required')
  assert.equal(await platform.rewarded(), false)
  assert.equal(await platform.interstitial(), false)
  assert.deepEqual(calls, ['ready'])
})

test('unsupported fullscreen breaks settle without leaving gameplay paused', async (t) => {
  const { ads } = setupSdk(t)
  const pauses = []
  const platform = await createPlatform(config, { setAdActive: value => pauses.push(value) })
  await platform.ready()
  delete ads.showFullscreen
  assert.equal(await platform.interstitial(), false)
  ads.showFullscreen = async () => { throw new Error('unsupported') }
  assert.equal(await platform.interstitial(), false)
  assert.deepEqual(pauses, [true, false, true, false])
  assert.equal(platform.canReward(), true)
})

test('ad attempts pause gameplay without overriding a concurrent SDK pause', async (t) => {
  const { ads, sdk, calls, document } = setupSdk(t, { isDev: true })
  const adPauses = []
  const sdkPauses = []
  let finish
  ads.showRewardedVideo = function () {
    this.emit('rewarded:start')
    return new Promise((resolve) => {
      finish = (success) => {
        this.emit('rewarded:close', success)
        resolve(success)
      }
    })
  }
  const platform = await createPlatform({ ...config, testMode: true }, {
    setAdActive: (paused) => adPauses.push(paused),
    setPlatformPaused: (paused) => sdkPauses.push(paused),
  })
  assert.equal(platform.status, 'sandbox')
  await platform.ready()
  platform.gameplayStart()
  assert.equal(await platform.interstitial(), false)

  const cancelled = platform.rewarded()
  assert.equal(await platform.rewarded(), false)
  assert.deepEqual(adPauses, [true])
  assert.deepEqual(calls, ['ready', 'play', 'stop'])
  sdk.emit('pause')
  finish(false)
  assert.equal(await cancelled, false)
  assert.deepEqual(adPauses, [true, false])
  assert.deepEqual(sdkPauses, [true])
  assert.deepEqual(calls, ['ready', 'play', 'stop'])
  sdk.emit('resume')
  assert.deepEqual(sdkPauses, [true, false])
  assert.deepEqual(calls, ['ready', 'play', 'stop', 'play'])

  platform.gameplayStop()
  assert.equal(await platform.interstitial(), true)
  const completed = platform.rewarded()
  finish(true)
  assert.equal(await completed, true)
  ads.showRewardedVideo = async () => { throw new Error('SDK request failed') }
  assert.equal(await platform.rewarded(), false)
  assert.equal(adPauses.at(-1), false)
  document.hidden = true
  assert.equal(platform.canReward(), false)
  assert.equal(platform.canInterstitial(), false)
})
