import {env} from 'cloudflare:workers'
import service from '../../../../worker.mjs'
export const dynamic='force-dynamic'
const handle=request=>service.fetch(request,env)
export {handle as GET,handle as POST,handle as PATCH,handle as DELETE,handle as PUT}
