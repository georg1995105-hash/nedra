// Official GamePush browser SDK endpoints, in fallback order.
const SDK_ORIGINS = [
  'https://gamepush.com/sdk/game-score.js',
  'https://s3-eu.gamepush.com/sdk/game-score.js',
  'https://s3.gamepush.com/files/gs/sdk/game-score.js',
]
const SDK_TIMEOUT_MS = 8500

function localeOf(language) {
  return /^ru(?:-|$)/i.test(language ?? '') ? 'ru' : 'en'
}

function standalone(language, status = 'standalone') {
  return {
    language,
    status,
    ready() {},
    gameplayStart() {},
    gameplayStop() {},
    canReward: () => false,
    canInterstitial: () => false,
    rewarded: async () => false,
    interstitial: async () => false,
  }
}

function loadGamePush(projectId, publicToken) {
  const callback = 'nedraGamePushInit'
  const params = new URLSearchParams({ projectId, publicToken, callback })
  return new Promise((resolve) => {
    let activeScript
    let settled = false
    const timer = setTimeout(() => finish(null), SDK_TIMEOUT_MS)

    function finish(sdk) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      activeScript?.remove()
      delete window[callback]
      resolve(sdk)
    }

    function load(index) {
      activeScript?.remove()
      const source = SDK_ORIGINS[index]
      if (!source) {
        finish(null)
        return
      }
      const script = document.createElement('script')
      script.async = true
      script.src = `${source}?${params}`
      script.onerror = () => {
        if (!settled) load(index + 1)
      }
      activeScript = script
      document.head.append(script)
    }

    window[callback] = async (sdk) => {
      try {
        await sdk.player.ready
        finish(sdk)
      } catch {
        finish(null)
      }
    }
    load(0)
  })
}

export async function createPlatform(config = {}, lifecycle = {}) {
  const browserLanguage = typeof navigator === 'object' ? navigator.language : 'ru'
  const localLanguage = localeOf(browserLanguage)
  if (config.platform !== 'gamepush') return standalone(localLanguage)

  const projectId = String(config.projectId ?? '').trim()
  const publicToken = String(config.publicToken ?? '').trim()
  if (!/^[1-9]\d*$/.test(projectId) || !publicToken || typeof window === 'undefined') {
    return standalone(localLanguage, 'missing-config')
  }

  const sdk = await loadGamePush(projectId, publicToken)
  if (!sdk) return standalone(localLanguage, 'sdk-unavailable')

  const ads = sdk.ads
  const sandbox = sdk.isDev === true
  const adsEnabled = config.testMode !== true || sandbox
  const status = adsEnabled ? (sandbox ? 'sandbox' : 'gamepush') : 'sandbox-required'
  const activeAds = new Set()
  let starting
  let started = false
  let gameplayRequested = false
  let gameplayReported = false
  let sdkPaused = sdk.isPaused === true
  let adRequested = false
  let reportedAdPause = false
  let reportedSdkPause = false

  async function notify(method) {
    try {
      await sdk[method]()
    } catch {
      // The local game remains usable if the platform rejects a lifecycle event.
    }
  }

  function syncGameplay() {
    const shouldPlay = started && gameplayRequested && !sdkPaused &&
      !adRequested && activeAds.size === 0
    if (shouldPlay === gameplayReported) return
    gameplayReported = shouldPlay
    void notify(shouldPlay ? 'gameplayStart' : 'gameplayStop')
  }

  function syncPause() {
    const adActive = adRequested || activeAds.size > 0
    const reportAdPause = adActive || (!lifecycle.setPlatformPaused && sdkPaused)
    syncGameplay()
    if (reportAdPause !== reportedAdPause) {
      reportedAdPause = reportAdPause
      lifecycle.setAdActive?.(reportAdPause)
    }
    if (sdkPaused !== reportedSdkPause) {
      reportedSdkPause = sdkPaused
      lifecycle.setPlatformPaused?.(sdkPaused)
    }
  }

  function setSdkPause(paused) {
    sdkPaused = paused
    syncPause()
  }

  sdk.on('pause', () => setSdkPause(true))
  sdk.on('resume', () => setSdkPause(false))
  for (const kind of ['fullscreen', 'rewarded', 'preloader']) {
    ads.on(`${kind}:start`, () => {
      activeAds.add(kind)
      syncPause()
    })
    ads.on(`${kind}:close`, () => {
      activeAds.delete(kind)
      syncPause()
      lifecycle.onAdAvailabilityChanged?.()
    })
  }
  syncPause()

  function canShow(kind) {
    if (!adsEnabled || !started || adRequested || sdkPaused || activeAds.size > 0 ||
      ads.isAdblockEnabled === true || document.hidden) return false
    return kind === 'rewarded'
      ? ads.isRewardedAvailable === true
      : !gameplayRequested && ads.isFullscreenAvailable === true
  }

  async function show(kind) {
    if (!canShow(kind)) return false
    adRequested = true
    try {
      syncPause()
      const result = kind === 'rewarded'
        ? await ads.showRewardedVideo()
        : await ads.showFullscreen()
      return result === true
    } catch {
      return false
    } finally {
      adRequested = false
      syncPause()
      lifecycle.onAdAvailabilityChanged?.()
    }
  }

  return {
    language: localeOf(sdk.language || browserLanguage),
    status,
    ready() {
      starting ??= notify('gameStart').then(() => {
        started = true
        syncGameplay()
        lifecycle.onAdAvailabilityChanged?.()
      })
      return starting
    },
    gameplayStart() {
      gameplayRequested = true
      syncGameplay()
    },
    gameplayStop() {
      gameplayRequested = false
      syncGameplay()
    },
    canReward: () => canShow('rewarded'),
    canInterstitial: () => canShow('fullscreen'),
    rewarded: () => show('rewarded'),
    interstitial: () => show('fullscreen'),
  }
}
