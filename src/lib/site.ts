let main = location.origin
/** Called once the server says which address is the main one. */
export const setSite = (url?: string) => { if (url) main = url }
/** For anything a customer or teammate receives. Files the page loads itself, such as PDF fonts, stay on location.origin. */
export const siteUrl = () => main
