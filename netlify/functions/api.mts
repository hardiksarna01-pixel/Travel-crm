import type { Config } from '@netlify/functions'
import { createApp } from '../../server/app'
import { connectNetlify } from '../../server/db'

const app = createApp(connectNetlify)
export default (req: Request) => app.fetch(req)
export const config: Config = { path: '/api/*' }
