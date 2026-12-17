// Receives text shared to the installed app (Android share sheet).
// Loaded into the service worker with importScripts, before Workbox's routes.
//
// Android POSTs the text to /share. It never appears in a URL, so it never reaches the
// browser history or any server: the service worker answers the POST itself, parks the text
// in a device-only cache, and sends the window to "/". The app takes it out (and deletes it)
// on start; see src/lib/prefill.ts.

const SHARE_CACHE = 'share-inbox'
const SHARE_KEY = '/__shared'

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/share') return

  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const pick = (k) => {
          const v = form.get(k)
          return typeof v === 'string' ? v.trim() : ''
        }
        const text = (pick('text') || pick('title')).slice(0, 1000)
        if (text) {
          // Expenses Capture (android/) sends the payment time as the title; anything else → now.
          const paidAt = Date.parse(pick('title'))
          const at = paidAt > Date.now() - 7 * 864e5 && paidAt <= Date.now() + 6e4 ? paidAt : Date.now()
          const cache = await caches.open(SHARE_CACHE)
          await cache.put(SHARE_KEY, new Response(JSON.stringify({ text, at })))
        }
      } catch {
        // Malformed share: just open the app.
      }
      return Response.redirect('/', 303)
    })(),
  )
})
