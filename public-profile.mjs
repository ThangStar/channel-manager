function count(text) {
  const m=String(text).trim().match(/^([\d.,\s]+?)\s*(billion|million|thousand|triệu|nghìn|[kmb])?(?:\s|$)/i)
  if(!m)return null
  const unit=(m[2]||'').toLowerCase(), scale=({k:1e3,thousand:1e3,'nghìn':1e3,m:1e6,million:1e6,'triệu':1e6,b:1e9,billion:1e9})[unit]||1
  const value=Math.round(Number(m[1].trim().replace(/\s/g,'').replace(scale===1?/[,.]/g:/,/g,scale===1?'':'.'))*scale)
  return Number.isSafeInteger(value)?value:null
}
function decodeHtml(value) {
 const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}
 return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(entity,code)=>{
   if(code[0]!=='#')return entities[code.toLowerCase()]??entity
   const point=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):Number(code.slice(1))
   return point>0&&point<=0x10ffff?String.fromCodePoint(point):entity
 })
}
function profileTitle(value,platform) {
 if(typeof value!=='string')return undefined
 let title=value.replace(/\s+/g,' ').trim()
 if(platform==='YouTube')title=title.replace(/\s+-\s+YouTube$/i,'')
 if(platform==='TikTok')title=title.replace(/\s*\|\s*TikTok$/i,'').replace(/\s+\(@[^)]+\)$/,'')
 if(platform==='Facebook')title=title.replace(/^\(\d+\+?\)\s*/,'').replace(/\s*\|\s*Facebook$/i,'')
 if(!title||/^(?:error|not found|tiktok\s*[-|]\s*make your day)$/i.test(title)||title.toLowerCase()===platform.toLowerCase()||/^(?:log\s*in|sign\s*(?:up|in)|đăng nhập|page not found|this (?:page|content) (?:isn't|is not)|just a moment|access denied|verify to continue|update your browser|unsupported browser)(?:\b|$)/i.test(title))return undefined
 return title
}
function parseProfile(html,platform) {
 const meta={}
 for(const match of html.matchAll(/<meta\b[^>]*>/gi)){
   const attrs=Object.fromEntries(Array.from(match[0].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),m=>[m[1].toLowerCase(),decodeHtml(m[3])]))
   meta[attrs.property||attrs.name||attrs.itemprop]=attrs.content
 }
 const pageTitle=html.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1]
 const title=[meta['og:title'],meta['twitter:title'],pageTitle&&decodeHtml(pageTitle)]
   .map(value=>profileTitle(value,platform)).find(Boolean)
 const data={title,avatar:meta['og:image']||'',followers:null,videoCount:null,totalViews:null,likes:null}
 const plain=html.replace(/\\u0022|&quot;|\\"/g,'"').replace(/\\u00a0|&nbsp;/gi,' ')
 if(platform==='TikTok'){
   const script=html.match(/<script[^>]+id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i)
   if(script){try{const info=JSON.parse(script[1]).__DEFAULT_SCOPE__['webapp.user-detail'].userInfo,s=info.statsV2||info.stats
     data.title=profileTitle(info.user?.nickname,platform)||data.title
     for(const [dst,src] of [['followers','followerCount'],['videoCount','videoCount'],['likes','heartCount']])if(/^\d+$/.test(String(s?.[src])))data[dst]=Number(s[src])
     data.avatar=info.user?.avatarMedium||data.avatar
   }catch{}}
 }
 const take=(pattern,source=plain)=>{const found=source.match(pattern);return found?count(found[1].trim()):null}
 const amount='([0-9][0-9.,]*(?:\\s?(?:million|thousand|triệu|nghìn|[KMB]))?)'
 if(platform==='YouTube'){
   data.followers=take(new RegExp(amount+'\\s+(?:subscribers?|người đăng ký)','i'))
   data.videoCount=take(new RegExp(amount+'\\s+videos?\\b','i'))
   data.totalViews=take(/"viewCountText"\s*:\s*\{\s*"simpleText"\s*:\s*"([\d,.]+) views"/i)
 }else if(platform==='Facebook'){
   data.channelId=(meta['al:android:url']||meta['al:ios:url'])?.match(/^fb:\/\/(?:profile|page)\/(\d+)/)?.[1]
   data.followers=take(/"(?:followers_count|follower_count)"\s*:\s*"?(\d+)/)||take(new RegExp(amount+'\\s+(?:followers?|người theo dõi)','i'),(meta['og:description']||'')+' '+plain)
 }
 if(!/^https:\/\//i.test(data.avatar))data.avatar=''
 return data
}
async function tiktokEmbedTitle(url) {
 const path=url.pathname.replace(/\/$/,'')
 if(!/^\/@[^/]+$/.test(path))return undefined
 try{
   const endpoint=new URL('https://www.tiktok.com/oembed')
   endpoint.searchParams.set('url','https://www.tiktok.com'+path)
   const response=await fetch(endpoint.href,{redirect:'manual',signal:AbortSignal.timeout(5000)})
   if(response.ok)return profileTitle((await response.json()).author_name,'TikTok')
 }catch{}
}
export async function readPublicPage(url,platform){
 let current=new URL(url)
 const headers={'Accept-Language':'en-US,en;q=0.9'}
 if(platform!=='YouTube')headers['User-Agent']='undici'
 const signal=AbortSignal.timeout(6500)
 try{for(let i=0;i<4;i++){
   const r=await fetch(current.href,{redirect:'manual',headers,signal})
   if(r.status>=300&&r.status<400&&r.headers.get('location')){const next=new URL(r.headers.get('location'),current);if(next.protocol!=='https:'||next.port||next.username||next.password||next.hostname.replace(/^(m|www)\./,'')!==current.hostname.replace(/^(m|www)\./,''))break;current=next;continue}
   if(!r.ok||!r.body)break
   const reader=r.body.getReader(),decoder=new TextDecoder();let html='',len=0
   while(len<4200000){const part=await reader.read();if(part.done)break;len+=part.value.length;html+=decoder.decode(part.value,{stream:true})}
   await reader.cancel();return html+decoder.decode()
 }}catch{}
 return ''
}
export async function readProfile(url,platform){
 const stamp=new Date().toISOString()
 const html=await readPublicPage(url,platform)
 let data=html?parseProfile(html,platform):undefined
 if(platform==='TikTok'&&!data?.title){
   const title=await tiktokEmbedTitle(new URL(url))
   if(title)data={...data,title}
 }
 return {...data,checked:stamp}
}
