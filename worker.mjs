import {readProfile} from "./public-profile.mjs"
import {readYouTubeChannel} from "./youtube-profile.mjs"
import {readTikTokChannel} from "./tiktok-profile.mjs"
import {readFacebookVideos} from "./facebook-videos.mjs"
import {platformForHost} from "./lib/channel-platform.mjs"

const youtubeTabs=new Set(['featured','videos','shorts','streams','playlists','posts','community','about','channels','live'])
const facebookPages=new Set(['about','videos','reels','photos','posts','reviews','mentions','followers','following'])
const logPageSize=50
const logIdPattern=/^[A-Za-z0-9_-]{1,128}$/
const logTypes=['success','warning','error']
const logTypeColumn="log_type TEXT CHECK(log_type IN ('success','warning','error'))"
const vietnamDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'})
const validDate=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value

function nameFromLink(url,platform){
 const parts=url.pathname.split('/').filter(Boolean)
 const [root,second,third,fourth]=parts
 let label
 if(platform==='YouTube'){
  if(root?.startsWith('@')&&root.length>1&&parts.length<3&&(!second||youtubeTabs.has(second)))label=root
  if(['channel','c','user'].includes(root)&&second&&parts.length<4&&(!third||youtubeTabs.has(third)))label=root==='channel'?'YouTube '+second:second
 }else if(platform==='TikTok'){
  if(parts.length===1&&root.startsWith('@')&&root.length>1)label=root
 }else if(root==='profile.php'&&parts.length===1){
  const id=url.searchParams.get('id')
  if(/^\d+$/.test(id??''))label='Facebook '+id
 }else if(['people','pages','p'].includes(root)&&second&&third&&/^\d+$/.test(third)&&parts.length<5&&(!fourth||facebookPages.has(fourth))){
  label=second
 }else if(root&&!['watch','reel','reels','videos','posts','groups','share','marketplace','events','login','home.php','story.php','photo.php','permalink.php'].includes(root.toLowerCase())&&parts.length<3&&(!second||facebookPages.has(second))){
  label=root
 }
 if(!label)return undefined
 try{return decodeURIComponent(label).trim()||undefined}catch{return undefined}
}

async function resolveSharedProfile(url,platform){
 const signal=AbortSignal.timeout(6500)
 try{
  for(let step=0;step<4;step++){
   const response=await fetch(url.href,{redirect:'manual',headers:{'User-Agent':'undici'},signal})
   await response.body?.cancel()
   const location=response.headers.get('location')
   if(response.status<300||response.status>=400||!location)return undefined
   const next=new URL(location,url)
   if(next.protocol!=='https:'||next.username||next.password||next.port||platformForHost(next.hostname)!==platform)return undefined
   if(nameFromLink(next,platform)&&!['vm.tiktok.com','vt.tiktok.com'].includes(next.hostname))return next
   url=next
  }
 }catch{}
}

export default {async fetch(req,env){
const path=new URL(req.url).pathname, json=(x,s=200)=>Response.json(x,{status:s,headers:{'Cache-Control':'no-store'}})
try{
const pg=env.DATABASE_URL, sql=async(q,args=[])=>{
if(!pg){const st=env.DB.prepare(q);return (await (args.length?st.bind(...args):st).all()).results}
let n=0;const res=await fetch('https://'+new URL(pg).hostname+'/sql',{method:'POST',headers:{'Neon-Connection-String':pg,'Content-Type':'application/json','Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query:q.replace(/\?/g,()=>'$'+(++n)),params:args})});if(!res.ok)throw Error();return (await res.json()).rows}
await sql('CREATE TABLE IF NOT EXISTS studio_channels(id TEXT PRIMARY KEY,name TEXT NOT NULL,url TEXT UNIQUE NOT NULL,platform TEXT NOT NULL,avatar TEXT NOT NULL)')
await sql('CREATE TABLE IF NOT EXISTS studio_reports(channel_id TEXT REFERENCES studio_channels(id) ON DELETE CASCADE,day TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(channel_id,day))')
await sql('CREATE TABLE IF NOT EXISTS studio_profiles(channel_id TEXT PRIMARY KEY REFERENCES studio_channels(id) ON DELETE CASCADE,payload TEXT NOT NULL)')
async function sync(channel,{includeVideos=false,snapshot,autoNamed}={}){
 const youtube=includeVideos&&channel.platform==='YouTube'
 const tiktok=includeVideos&&channel.platform==='TikTok'
 let fresh=snapshot
 if(youtube)fresh=await readYouTubeChannel(channel.url)
 if(tiktok)fresh=await readTikTokChannel(channel.url)
 if(!fresh||((youtube||tiktok)&&!fresh.title)){
  const publicProfile=await readProfile(channel.url,channel.platform)
  fresh={...publicProfile,...Object.fromEntries(Object.entries(fresh??{}).filter(([,value])=>value!=null))}
 }
 const facebook=includeVideos&&channel.platform==='Facebook'
 const recentVideos=facebook?await readFacebookVideos(channel,fresh,env.FACEBOOK_PAGE_ACCESS_TOKEN):fresh.recentVideos
 const old=(await sql('SELECT payload FROM studio_profiles WHERE channel_id=?',[channel.id]))[0]
 const profile=old?JSON.parse(old.payload):{}
 const metrics=['followers','videoCount','totalViews','likes']
 profile.partial=!metrics.some(k=>fresh[k]!=null)
 for(const k of metrics)if(fresh[k]!=null){profile[k]=fresh[k];profile[k+'At']=fresh.checked}
 for(const key of ['title','description','country','joinedAt','channelId']){
  if(fresh[key]!=null)profile[key]=fresh[key]
 }
 if(autoNamed!==undefined)profile.autoNamed=autoNamed
 const inferredName=nameFromLink(new URL(channel.url),channel.platform)
 const oldFallback=channel.name===inferredName||/^(?:Update Your Browser|Unsupported Browser)$/i.test(channel.name)
 const rename=profile.autoNamed===true||(profile.autoNamed===undefined&&oldFallback)
 if(rename&&fresh.title&&fresh.title!==channel.name){
  await sql('UPDATE studio_channels SET name=? WHERE id=? AND url=? AND name=?',[fresh.title,channel.id,channel.url,channel.name])
  profile.autoNamed=true
 }
 if(includeVideos){
  profile.videosAttemptedAt=fresh.checked
  profile.videosUnavailable=!Array.isArray(recentVideos)
  profile.videosAccessRequired=facebook&&profile.videosUnavailable
  if(!profile.videosUnavailable){
   profile.recentVideos=recentVideos
   profile.videosChecked=fresh.checked
  }
 }
 profile.checked=fresh.checked
 await sql('INSERT INTO studio_profiles SELECT id,? FROM studio_channels WHERE id=? AND url=? ON CONFLICT(channel_id) DO UPDATE SET payload=excluded.payload',[JSON.stringify(profile),channel.id,channel.url])
 if(fresh.avatar)await sql('UPDATE studio_channels SET avatar=? WHERE id=? AND url=?',[fresh.avatar,channel.id,channel.url])
 return profile
}
const parts=path.replace(/\/$/,'').split('/'),id=parts[3],action=parts[4],day=parts[5],method=req.method
const missing=()=>json({error:'Không tìm thấy tài nguyên'},404),bad=()=>json({error:'JSON hoặc trường dữ liệu không hợp lệ'},400)
if(parts[2]!=='channels'||parts.length>6||(action&&!['sync','reports','logs'].includes(action))||(day&&action!=='reports'))return missing()
if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return json({},403)
const previous=id?(await sql('SELECT * FROM studio_channels WHERE id=?',[id]))[0]:null
if(id&&!previous)return missing()
if(action==='logs'){
 if(!id)return missing()
 if(!['GET','POST'].includes(method))return json({error:'Phương thức không được hỗ trợ'},405)
 await sql('CREATE TABLE IF NOT EXISTS studio_logs(channel_id TEXT NOT NULL REFERENCES studio_channels(id) ON DELETE CASCADE,id TEXT NOT NULL,log_date TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL,'+logTypeColumn+',PRIMARY KEY(channel_id,id))')
 if(pg){
  const columns=await sql("SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='studio_logs' AND column_name='log_type'")
  if(!columns.length)await sql('ALTER TABLE studio_logs ADD COLUMN IF NOT EXISTS '+logTypeColumn)
 }else{
  const hasLogType=async()=>(await sql('PRAGMA table_info(studio_logs)')).some(column=>column.name==='log_type')
  if(!await hasLogType()){
   try{await sql('ALTER TABLE studio_logs ADD COLUMN '+logTypeColumn)}
   catch(error){if(!await hasLogType())throw error}
  }
 }
 await sql('CREATE INDEX IF NOT EXISTS studio_logs_channel_date_idx ON studio_logs(channel_id,log_date DESC,created_at DESC,id DESC)')
 const columns='id,log_date AS date,content,log_type AS type,created_at AS "createdAt"'
 const findLog=async key=>(await sql('SELECT '+columns+' FROM studio_logs WHERE channel_id=? AND id=?',[id,key]))[0]
 if(method==='GET'){
  const before=new URL(req.url).searchParams.get('before')
  if(before!==null&&!logIdPattern.test(before))return bad()
  const cursor=before&&await findLog(before)
  if(before&&!cursor)return json({error:'Mốc phân trang log không hợp lệ'},400)
  const rows=await sql('SELECT '+columns+' FROM studio_logs WHERE channel_id=?'+(cursor?' AND (log_date,created_at,id)<(?,?,?)':'')+' ORDER BY log_date DESC,created_at DESC,id DESC LIMIT ?',[id,...(cursor?[cursor.date,cursor.createdAt,cursor.id]:[]),logPageSize+1])
  const logs=rows.slice(0,logPageSize)
  return json({logs,nextCursor:rows.length>logPageSize?logs.at(-1).id:null})
 }
 let logBody
 try{logBody=await req.json()}catch{return bad()}
 if(!logBody||typeof logBody!=='object'||Array.isArray(logBody))return bad()
 if(typeof logBody.content!=='string'||!logBody.content.trim()||logBody.content.length>10000)return json({error:'Nội dung log phải có từ 1 đến 10.000 ký tự.'},400)
 if(!logTypes.includes(logBody.type))return json({error:'Loại log phải là success, warning hoặc error.'},400)
 const now=new Date()
 const [inserted]=await sql('INSERT INTO studio_logs(channel_id,id,log_date,content,created_at,log_type) SELECT id,?,?,?,?,? FROM studio_channels WHERE id=? RETURNING '+columns,[crypto.randomUUID(),vietnamDate.format(now),logBody.content.trim(),now.toISOString(),logBody.type,id])
 return inserted?json({log:inserted},201):missing()
}
const expose=(obj,platform)=>platform==='YouTube'&&obj.followers!=null?{...obj,subscribers:obj.followers}:obj
async function channels(){return (await sql('SELECT c.*,p.payload FROM studio_channels c LEFT JOIN studio_profiles p ON p.channel_id=c.id '+(id?'WHERE c.id=?':'ORDER BY c.name'),id?[id]:[])).map(({payload,...c})=>{
 const profile=JSON.parse(payload||'{}')
 if(!id)delete profile.recentVideos
 return {...c,profile:expose(profile,c.platform)}
})}
async function reports(){return (await sql('SELECT r.*,c.platform FROM studio_reports r JOIN studio_channels c ON c.id=r.channel_id '+(id?'WHERE r.channel_id=? ':'')+(day?'AND r.day=? ':'')+'ORDER BY r.day',[...(id?[id]:[]),...(day?[day]:[])])).map(r=>expose({...JSON.parse(r.payload),id:r.channel_id,date:r.day},r.platform))}
if(method==='GET'&&!action)return id?json({channel:(await channels())[0],reports:await reports()}):json({storage:pg?'Neon':'D1',channels:await channels(),reports:await reports()})
if(action==='reports'&&method==='GET'){const rows=await reports();return day?(rows.length?json(rows[0]):missing()):json({reports:rows})}
if(day&&method==='DELETE'){const rows=await sql('DELETE FROM studio_reports WHERE channel_id=? AND day=? RETURNING day',[id,day]);return rows.length?json({ok:true}):missing()}
if(id&&method==='DELETE'&&!action){await sql('DELETE FROM studio_channels WHERE id=?',[id]);return json({ok:true})}
if(action==='sync'&&method==='POST')return json(expose(await sync(previous,{includeVideos:true}),previous.platform))
if(!(action==='reports'&&!day&&method==='PUT'||!action&&(id?method==='PATCH':method==='POST')))return json({error:'Phương thức không được hỗ trợ'},405)
let b;try{b=await req.json()}catch{return bad()}
if(!b||typeof b!=='object'||Array.isArray(b))return bad()
if(action==='reports'){
 if(previous.platform==='YouTube')b.followers=b.subscribers??b.followers
 else if('subscribers' in b)return bad()
 delete b.subscribers
 if(!validDate(b.date)||!['views','followers'].every(k=>Number.isSafeInteger(b[k])&&b[k]>=0)||!Array.isArray(b.videos)||!b.videos.every(v=>v&&typeof v.title==='string'&&Number.isSafeInteger(v.views)&&v.views>=0))return bad()
 await sql('INSERT INTO studio_reports VALUES(?,?,?) ON CONFLICT(channel_id,day) DO UPDATE SET payload=excluded.payload',[id,b.date,JSON.stringify(b)]);return json({ok:true})}
const selectedPlatform=b.platform
if(id){if(!('name' in b||'url' in b||'platform' in b))return bad();b={...previous,...b}}
if(typeof b.url!=='string')return bad()
const input=b.url.trim()
let u;try{u=new URL(/^https?:\/\//i.test(input)?input:'https://'+input)}catch{return json({error:'URL không hợp lệ'},400)}
const p=platformForHost(u.hostname)
if(!p||u.protocol!=='https:'||u.username||u.password||u.port||u.pathname==='/')return json({error:'Nhập URL HTTPS của kênh YouTube, TikTok hoặc Facebook'},400)
if(selectedPlatform!==undefined&&selectedPlatform!==p)return json({error:'Nền tảng phải là YouTube, TikTok hoặc Facebook và phải khớp với URL kênh.'},400)
const autoName=!id&&(b.name===undefined||p==='YouTube'&&typeof b.name==='string'&&!b.name.trim())
if(!autoName&&(typeof b.name!=='string'||!b.name.trim()))return bad()
if(autoName&&(['vm.tiktok.com','vt.tiktok.com'].includes(u.hostname)||(p==='Facebook'&&/^\/share\/[\w-]+\/?$/.test(u.pathname)))){
 u=await resolveSharedProfile(u,p)
 if(!u)return json({error:'Không đọc được hồ sơ từ link chia sẻ. Hãy mở link và sao chép URL trực tiếp của hồ sơ kênh.'},400)
}
const fallback=autoName?nameFromLink(u,p):undefined
if(autoName&&!fallback)return json({error:'Hãy dán link hồ sơ kênh, ví dụ https://www.youtube.com/@tenkenh'},400)
const key=id||crypto.randomUUID()
const duplicate=()=>json({error:'URL này đã có trong danh sách'},409)
if((await sql('SELECT id FROM studio_channels WHERE url=? AND id<>?',[u.href,key])).length)return duplicate()
let snapshot
if(autoName){
 if(p==='YouTube')snapshot=await readYouTubeChannel(u.href,{includeVideos:false})
 if(!snapshot?.title)snapshot=await readProfile(u.href,p)
 if(p==='YouTube'&&!snapshot.title)return json({error:'Chưa lấy được tên kênh từ YouTube. Hãy kiểm tra link hồ sơ kênh rồi thử lại.'},422)
}
const name=autoName?snapshot.title||fallback:b.name.trim()
const avatar=previous?.url===u.href?previous.avatar:''
const values=[name,u.href,p,avatar,key]
if(id)await sql('UPDATE studio_channels SET name=?,url=?,platform=?,avatar=? WHERE id=?',values)
else if(!(await sql('INSERT INTO studio_channels(name,url,platform,avatar,id) VALUES(?,?,?,?,?) ON CONFLICT(url) DO NOTHING RETURNING id',values)).length)return duplicate()
if(previous&&previous.url!==u.href)await sql('DELETE FROM studio_profiles WHERE channel_id=?',[id])
const autoNamed=id?(name!==previous.name?false:undefined):autoName
return json({id:key,name,platform:p,profile:expose(await sync({id:key,name,url:u.href,platform:p},{snapshot,autoNamed}),p)})
}catch{return json({error:'Không thể xử lý yêu cầu. Kiểm tra dữ liệu hoặc kết nối cơ sở dữ liệu.'},500)}}}
