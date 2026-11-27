'use client'
import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import Guide from './api-guide'
import ChannelLogs from './channel-logs'
import RecentVideos from './recent-videos'
import {platformForHost} from '../lib/channel-platform.mjs'
import {Chart,platforms,hues} from './chart'
import {Layers,LayoutDashboard,PanelsTopLeft,Braces,Plus,Users,Play,Eye,RefreshCw,Search,ChevronRight,Copy} from 'lucide-react'
const date=i=>new Date(Date.now()-86400000*i).toISOString().slice(0,10)
const num=n=>n==null?'—':n.toLocaleString('vi-VN')
const channelUrlExamples={YouTube:'https://www.youtube.com/@tenkenh',TikTok:'https://www.tiktok.com/@tenkenh',Facebook:'https://www.facebook.com/tenkenh'}
const viewHashes={overview:'',list:'#channels',api:'#api'}
const currentHash=()=>window.location.hash
const serverHash=()=>''
function subscribeHash(update){
 window.addEventListener('hashchange',update)
 return ()=>window.removeEventListener('hashchange',update)
}
function readView(hash){
 const channel=hash.match(/^#channels\/([A-Za-z0-9_-]+)$/)
 if(channel)return {view:'detail',id:channel[1]}
 return {view:hash===viewHashes.list?'list':hash===viewHashes.api?'api':'overview',id:null}
}
function go(view,id){
 const hash=view==='detail'?'#channels/'+encodeURIComponent(id):viewHashes[view]
 if(currentHash()!==hash)window.location.hash=hash
}
const sample=['Ống Kính Việt','Chuyện Phố','Góc Sáng Tạo'].map((name,i)=>({id:'sample'+i,name,platform:platforms[i]}))
const example=sample.flatMap((c,j)=>Array.from({length:30},(_,i)=>({id:c.id,date:date(29-i),views:Math.round((9200-j*2700)*(1+.19*Math.sin(i*.9+j)+i/40)),followers:38000-j*9000+i*50,videos:[{title:['Một ngày ở phố cổ','Dạo quanh thành phố','Góc làm việc của mình'][j],views:10460}]})))
async function api(path='',method='GET',body){const res=await fetch('/api/channels'+path,{method,cache:'no-store',headers:{'Content-Type':'application/json'},body:body&&JSON.stringify(body)});const d=await res.json();if(!res.ok)throw Error(d.error||'Yêu cầu thất bại');return d}
function Face({c}){const [failed,set]=useState(false);return c.avatar&&!failed?<img className="face" src={c.avatar} onError={()=>set(true)} alt=""/>:<i className={'face tint'+platforms.indexOf(c.platform)}>{c.name.split(' ').slice(0,2).map(x=>x[0]).join('')}</i>}
function ChannelId({id}){
 const field=useRef(null)
 const [status,setStatus]=useState('')
 async function copy(){
  try{
   await navigator.clipboard.writeText(id)
   setStatus('Đã sao chép ID kênh.')
  }catch{
   field.current?.focus()
   field.current?.select()
   let copied=false
   try{copied=document.execCommand('copy')}catch{}
   setStatus(copied?'Đã sao chép ID kênh.':'Đã chọn ID. Dùng lệnh sao chép của thiết bị.')
  }
 }
 return <div className="channel-id">
  <label>ID kênh<input ref={field} type="text" readOnly value={id} size={36}/></label>
  <button type="button" aria-label="Sao chép ID kênh" onClick={copy}><Copy aria-hidden="true"/> Sao chép</button>
  {status&&<small role="status">{status}</small>}
 </div>
}
export default function Studio(){
 const [data,update]=useState(null),[range,period]=useState(7),[search,find]=useState(''),[filter,platform]=useState(''),[error,fail]=useState(''),[busy,wait]=useState(false),[form,edit]=useState(null),dlg=useRef(null)
 const {view,id}=readView(useSyncExternalStore(subscribeHash,currentHash,serverHash))
 const [detail,setDetail]=useState(null)
 async function load(){update(await api())}
 useEffect(()=>{api().then(update).catch(e=>fail(e.message))},[])
 async function run(fn){if(busy)return;wait(true);fail('');try{await fn();await load()}catch(e){fail(e.message)}finally{wait(false)}}
 function open(c){fail('');edit(c||{url:'',platform:'YouTube'});dlg.current.showModal()}
 function changeChannelUrl(url){
  let detected
  if(!form.id){
   const input=url.trim()
   try{detected=platformForHost(new URL(/^https?:\/\//i.test(input)?input:'https://'+input).hostname)}catch{}
  }
  edit({...form,url,platform:detected??form.platform})
 }
 let demo=data&&!data.channels.length,cs=demo?sample:data?.channels||[],rs=demo?example:data?.reports||[],selected=view==='detail'?cs.find(x=>x.id===id):null
 const missingChannel=Boolean(data&&view==='detail'&&!selected)
 const detailId=!demo?selected?.id:null,detailUrl=detailId?selected.url:null
 const currentDetail=detail?.id===detailId&&detail?.url===detailUrl?detail:null
 const loadingDetails=Boolean(detailId&&(!currentDetail||currentDetail.pending))
 const c=currentDetail?.profile?{...selected,profile:currentDetail.profile}:selected
 const scope=c?[c]:cs,days=Array.from({length:range},(_,i)=>date(range-1-i)),reports=rs.filter(r=>days.includes(r.date)&&scope.some(x=>x.id===r.id)),sum=a=>a.length?a.reduce((a,b)=>a+b,0):null,views=sum(reports.map(r=>r.views)),latest=x=>rs.filter(r=>r.id===x.id).at(-1),followers=x=>x.profile?.followers!=null&&(!latest(x)||x.profile.followersAt?.slice(0,10)>=latest(x).date)?x.profile.followers:latest(x)?.followers,vid=x=>x.profile?.videoCount??latest(x)?.videos.length
 useEffect(()=>{
  if(!detailId)return
  let active=true
  const path='/'+detailId
  const show=(profile,pending)=>{if(active)setDetail({id:detailId,url:detailUrl,profile,pending})}
  async function loadDetails(){
   let profile
   try{
    const {channel}=await api(path)
    if(!active||channel.url!==detailUrl)return
    profile=channel.profile
    const lastAttempt=Date.parse(profile?.videosAttemptedAt)
    const refresh=!Number.isFinite(lastAttempt)||Date.now()-lastAttempt>=30*60*1000
    show(profile,refresh)
    if(refresh){
     profile=await api(path+'/sync','POST')
     show(profile,false)
     if(profile.autoNamed){
      const next=await api()
      if(active)update(next)
     }
    }
   }catch(e){if(active)setDetail({id:detailId,url:detailUrl,profile,error:e.message})}
  }
  loadDetails()
  return()=>{active=false}
 },[detailId,detailUrl])
 function refreshProfile(){
  run(async()=>{
   const profile=await api('/'+id+'/sync','POST')
   if(detailId)setDetail({id:detailId,url:detailUrl,profile})
  })
 }
 const labels={overview:'Tổng quan',list:'Danh sách kênh',api:'Tài liệu API',detail:c?.name??'Chi tiết kênh'},metrics=[['Kênh quản lý',scope.length,Layers,'YouTube · TikTok · Facebook'],['Lượt xem',views,Eye,'Theo báo cáo trong kỳ'],...(c?[[c.platform==='YouTube'?'Người đăng ký':'Người theo dõi',followers(c),Users,c.platform]]:[['Người đăng ký',sum(scope.filter(x=>x.platform==='YouTube').map(followers).filter(n=>n!=null)),Users,'YouTube'],['Người theo dõi',sum(scope.filter(x=>x.platform!=='YouTube').map(followers).filter(n=>n!=null)),Users,'Facebook · TikTok']]),['Video',sum(scope.map(vid).filter(n=>n!=null)),Play,'Tổng số đã ghi nhận']]
 function inspect(x){go('detail',x.id)}
 const visibleChannels=view==='list'
  ?cs.filter(channel=>(!filter||filter===channel.platform)&&channel.name.toLowerCase().includes(search.trim().toLowerCase()))
  :cs
 return <><aside><div className="brand"><b className="monogram">K<span>/</span>S</b>Kênh Studio</div><nav>{[[LayoutDashboard,'overview'],[PanelsTopLeft,'list'],[Braces,'api']].map(([Icon,v])=><button className={(view===v||view==='detail'&&v==='list')?'active':''} onClick={()=>go(v)} key={v}><Icon size={18}/>{labels[v]}</button>)}</nav><footer>Không gian cá nhân</footer></aside><main><header>Kênh Studio <ChevronRight size={14}/>{labels[view]}<span>{demo?'Dữ liệu minh họa':data?.storage}</span></header><div className="title"><div><div className="channel-title"><h1>{view==='overview'?'Tổng quan kênh':labels[view]}</h1>{detailId&&<ChannelId key={detailId} id={detailId}/>}</div><p>{c?c.platform:view==='overview'?'Hiệu suất nội dung trên YouTube, TikTok và Facebook.':view==='api'?'Cập nhật báo cáo từ ứng dụng hoặc trợ lý AI.':'Quản lý hồ sơ và dữ liệu của từng kênh.'}</p></div>{(view==='overview'||view==='list')&&<button className="primary" onClick={()=>open()}><Plus/>Thêm kênh</button>}{c&&!demo&&<button disabled={busy||(detailId&&loadingDetails)} onClick={refreshProfile}><RefreshCw/>{busy||(detailId&&loadingDetails)?'Đang lấy…':'Lấy lại số liệu'}</button>}</div>{error&&<p role="alert">{error}</p>}{!data?<p>Đang tải dữ liệu…</p>:view==='api'?<Guide/>:missingChannel?<section><h2>Không tìm thấy kênh</h2><p>Kênh có thể đã bị xóa hoặc link không còn hợp lệ.</p><button type="button" onClick={()=>go('list')}>Về danh sách kênh</button></section>:<>
 {(view==='overview'||c)&&<div className="metrics">{metrics.map(([label,n,Icon,sub])=><article key={label}><div><Icon size={17}/>{label}</div><strong>{num(n)}</strong><small>{n==null?'Chưa có dữ liệu':sub}</small></article>)}</div>}
 {c&&<ChannelLogs key={c.id} channelId={detailId} request={api}/>}
 {detailId&&<RecentVideos channel={c} loading={loadingDetails||busy} error={currentDetail?.error}/>}
 {c&&!demo&&<section><div className="heading"><h2>Hồ sơ công khai</h2><div><button onClick={()=>open(c)}>Sửa</button> <button disabled={busy} onClick={()=>confirm('Xóa kênh, toàn bộ báo cáo và lịch sử máy chủ?')&&run(async()=>{await api('/'+id,'DELETE');go('list')})}>Xóa</button></div></div><div className="channel-public"><Face c={c}/><div>{c.profile?.title&&c.profile.title!==c.name&&<strong>{c.profile.title}</strong>}<a href={c.url} target="_blank" rel="noreferrer">{c.url}</a></div></div><p>Lượt xem tích lũy: {num(c.profile?.totalViews)}{c.platform!=='YouTube'&&<>　·　Lượt thích: {num(c.profile?.likes)}</>}</p>{(c.profile?.country||c.profile?.joinedAt)&&<p>{[c.profile.country,c.profile.joinedAt&&'Tham gia '+c.profile.joinedAt].filter(Boolean).join(' · ')}</p>}{c.profile?.description&&<details className="channel-description"><summary>Giới thiệu kênh</summary><p>{c.profile.description}</p></details>}<small>{c.profile?.checked?'Kiểm tra '+new Date(c.profile.checked).toLocaleString('vi-VN'):'Chưa đồng bộ'} {c.profile?.partial?'· Nguồn chưa trả về chỉ số. Giữ số liệu gần nhất nếu có.':''}</small></section>}
 {view==='overview'&&<div className="charts"><section className="signal"><div className="heading"><h2>Diễn biến lượt xem</h2><select aria-label="Khoảng thời gian" value={range} onChange={e=>period(+e.target.value)}><option value="7">7 ngày</option><option value="30">30 ngày</option></select></div><div className="legend">{platforms.map((p,i)=><span key={p}><i style={{background:hues[i]}}/>{p}</span>)}</div><Chart dates={days} reports={reports} channels={scope}/></section><section className="share"><h2>Tỷ trọng nền tảng</h2><small>Đóng góp vào lượt xem trong kỳ</small>{platforms.map((p,i)=>{const v=sum(reports.filter(r=>scope.some(x=>x.platform===p&&x.id===r.id)).map(x=>x.views)),pct=v!=null&&views?Math.round(100*v/views):null;return <div className="shareRow" key={p}><div><b>{p}</b><span>{pct==null?'—':pct+'%'}</span></div><progress max="100" value={pct||0} style={{'--hue':hues[i]}}/><small>{num(v)} lượt xem</small></div>})}</section></div>}
 {c?<section><h2>Video trong báo cáo</h2>{latest(c)?.videos.length?latest(c).videos.map((v,i)=><div className="item" key={i}>{v.title}<b>{num(v.views)} lượt xem</b></div>):<p>Chưa có báo cáo video.</p>}</section>:
  <section className="channel-list">
   <div className="heading">
    <h2>Danh sách kênh <em>{visibleChannels.length}</em></h2>
    {view==='overview'
     ? <button type="button" onClick={()=>go('list')}>Xem tất cả</button>
     : <div className="channel-toolbar">
      <label className="search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Tìm tên kênh" value={search} onChange={e=>find(e.target.value)} placeholder="Tìm tên kênh"/></label>
      <select aria-label="Lọc theo nền tảng" value={filter} onChange={e=>platform(e.target.value)}><option value="">Mọi nền tảng</option>{platforms.map(p=><option key={p}>{p}</option>)}</select>
     </div>}
   </div>
   {visibleChannels.length
    ? <ul className="channel-grid">
     {visibleChannels.map(x=><li key={x.id}>
      <button type="button" className="channel-card" onClick={()=>inspect(x)}>
       <span className="channel-card-heading">
        <Face c={x}/>
        <span className="channel-card-identity"><strong>{x.name}</strong><small>{x.platform}</small></span>
        <span className="channel-card-arrow"><ChevronRight aria-hidden="true" size={17}/></span>
       </span>
       <span className="channel-card-stats">
        <span><small>{x.platform==='YouTube'?'Người đăng ký':'Người theo dõi'}</small><b>{num(followers(x))}</b></span>
        <span><small>Lượt xem trong kỳ</small><b>{num(sum(reports.filter(r=>r.id===x.id).map(r=>r.views)))}</b></span>
       </span>
      </button>
     </li>)}
    </ul>
    : <p>Không tìm thấy kênh phù hợp.</p>}
  </section>}</>}</main>
 <dialog ref={dlg}>
  <form onSubmit={e=>{
   e.preventDefault()
   run(async()=>{
    const payload={url:form.url,platform:form.platform}
    if(form.id)payload.name=form.name
    await api(form.id?'/'+form.id:'',form.id?'PATCH':'POST',payload)
    dlg.current.close()
   })
  }}>
   <h2>{form?.id?'Sửa kênh':'Thêm kênh'}</h2>
   <fieldset className="platform-picker">
    <legend>Nền tảng</legend>
    {platforms.map(p=><label key={p}><input type="radio" required name="platform" value={p} checked={(form?.platform??'YouTube')===p} onChange={()=>edit({...form,platform:p})}/>{p}</label>)}
   </fieldset>
   {form?.id&&<label>Tên kênh<input required type="text" value={form.name} onChange={e=>edit({...form,name:e.target.value})}/></label>}
   <label>URL kênh<input required type={form?.id?'url':'text'} inputMode="url" placeholder={channelUrlExamples[form?.platform??'YouTube']} value={form?.url??''} onChange={e=>changeChannelUrl(e.target.value)}/></label>
   <small>{form?.id?'Avatar và số liệu được đọc từ hồ sơ công khai khi lưu.':'Dán link hồ sơ để tự nhận diện nền tảng và lấy tên kênh khi lưu.'}</small>
   {error&&<p role="alert">{error}</p>}
   <div className="actions"><button type="button" onClick={()=>dlg.current.close()}>Hủy</button><button disabled={busy} className="primary">{busy?'Đang đọc hồ sơ…':'Lưu kênh'}</button></div>
  </form>
 </dialog></>
}
