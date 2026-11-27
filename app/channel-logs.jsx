import {useEffect,useState} from 'react';

const typeLabels={success:'Thành công',warning:'Cảnh báo',error:'Lỗi'};

export default function ChannelLogs({channelId,request}) {
  const [page,setPage]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const path=channelId?'/'+channelId+'/logs':null;

  useEffect(()=>{
    if(!path)return;
    let active=true;
    request(path)
      .then(result=>{if(active)setPage(result)})
      .catch(error=>{if(active)setError(error.message)});
    return ()=>{active=false};
  },[path,request]);

  async function reload(before) {
    setBusy(true);
    setError('');
    try {
      const next=await request(path+(before?'?before='+encodeURIComponent(before):''));
      setPage(current=>before?{...next,logs:[...current.logs,...next.logs]}:next);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="heading">
        <h2>Log máy chủ</h2>
        {channelId&&<button disabled={busy||(!page&&!error)} onClick={()=>reload()}>Tải lại log</button>}
      </div>
      {!channelId&&<p>Thêm kênh để nhận log từ máy chủ.</p>}
      {channelId&&!page&&!error&&<p role="status">Đang tải lịch sử…</p>}
      {error&&<p role="alert">{error}</p>}
      {page?.logs.length===0&&<p>Máy chủ chưa gửi log cho kênh này.</p>}
      {page?.logs.length>0&&(
        <ol className="channel-logs">
          {page.logs.map(log=>(
            <li key={log.id}>
              <time dateTime={log.date}>{log.date.split('-').reverse().join('-')}</time>
              <span>{': '+log.content}</span>
              {typeLabels[log.type]&&<span className={'log-type '+log.type}>{typeLabels[log.type]}</span>}
            </li>
          ))}
        </ol>
      )}
      {page?.nextCursor&&<button disabled={busy} onClick={()=>reload(page.nextCursor)}>Tải log cũ hơn</button>}
    </section>
  );
}
