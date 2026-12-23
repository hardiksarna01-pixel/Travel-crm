import type { Config, Context } from '@netlify/functions'
import { createApp } from '../../server/app'
import { connectNetlify } from '../../server/db'
import { mainAddress } from '../../server/site'

const app = createApp(connectNetlify)
export default (req: Request, ctx: Context) => app.fetch(req, { site: mainAddress(ctx) })
export const config: Config = { path: '/api/*' }
