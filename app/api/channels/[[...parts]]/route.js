import {getStudioEnvironment} from '../../../../lib/studio-environment.mjs'
import service from '../../../../worker.mjs'
export const dynamic='force-dynamic'
const handle=request=>{
 const env=getStudioEnvironment()
 if(!env.DATABASE_URL&&!env.DB){
  return Response.json({error:'Chưa cấu hình DATABASE_URL cho Kênh Studio.'},{status:503,headers:{'Cache-Control':'no-store'}})
 }
 return service.fetch(request,env)
}
export {handle as GET,handle as POST,handle as PATCH,handle as DELETE,handle as PUT}
