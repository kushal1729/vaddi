/** True inside the phone app, whose pages are bundled with it. Set while building, so the website never carries this code. */
export const inApp = process.env.APP_BUILD === '1'

/** Where a server route lives: on this site, or, from the phone app, on the website. */
export const serverUrl = (path: string) => (inApp ? process.env.SITE_URL! : '') + path

/** A page of the website, for a link that is opened from an email or another app. */
export const siteUrl = (path: string) => (inApp ? process.env.SITE_URL! : location.origin) + path
