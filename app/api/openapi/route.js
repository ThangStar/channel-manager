import {spec} from '../../contract'
export function GET(request){return Response.json(spec(new URL(request.url).origin))}
