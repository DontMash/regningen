import {
  localizedPages,
  locales,
  paraglideOptions,
  sourceLocale,
} from '../i18n/config.ts'

/**
 * Where the installed app starts. It has no language, so that the one used
 * last is chosen at each launch.
 */
export const APP_START_PATH = '/invoice'

/**
 * A page without content that the service worker answers for addresses without
 * a language. It decides in the browser what the server cannot know offline.
 */
export const APP_ENTRY_PATH = '/app-entry.html'

/** An expression for the remembered language, then the browser's, then German. */
export const CHOSEN_LOCALE_EXPRESSION = `(function(){var supported=${JSON.stringify(locales)},name=${JSON.stringify(`${paraglideOptions.cookieName}=`)};var saved=document.cookie.split(';').map(function(v){return v.trim()}).find(function(v){return v.indexOf(name)===0});var locale=saved?saved.slice(name.length):'';if(supported.indexOf(locale)<0){locale=(navigator.languages||[navigator.language]).map(function(v){return v.toLowerCase().split('-')[0]}).find(function(v){return supported.indexOf(v)>=0})||${JSON.stringify(sourceLocale)}}return locale})()`

function localizedPaths(internal: string) {
  const page = localizedPages.find((entry) => entry.internal === internal)
  if (!page) throw new Error(`Unknown page: ${internal}`)
  return Object.fromEntries(locales.map((locale) => [locale, page[locale]]))
}

export const landingPaths = localizedPaths('/')
export const appStartPaths = localizedPaths(APP_START_PATH)

/** Whether the browser's address is the Landing Page's. */
export function isLandingPage(pathname: string) {
  return (
    pathname === '/' || Object.values<string>(landingPaths).includes(pathname)
  )
}

/** Only an installed app skips the Landing Page; a browser tab shows it. */
export const APP_ENTRY_SCRIPT = `(function(){var standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;var paths=standalone||location.pathname.indexOf(${JSON.stringify(APP_START_PATH)})===0?${JSON.stringify(appStartPaths)}:${JSON.stringify(landingPaths)};location.replace(paths[${CHOSEN_LOCALE_EXPRESSION}]+location.search+location.hash)})();`

export const APP_ENTRY_DOCUMENT = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>regningen</title><script>${APP_ENTRY_SCRIPT}</script></head><body></body></html>`
