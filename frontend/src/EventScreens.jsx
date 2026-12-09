import React, { useEffect, useState } from 'react';
import { WarningCircle, PersonSimple, Leaf, VideoCamera, ImageSquare } from '@phosphor-icons/react';
const eventIcons = { fall: WarningCircle, immobility: PersonSimple, environment: Leaf, device: VideoCamera };
import { deliveryLabel } from './activityLabels';
import { go, dateTime, eventNames } from './api';
import { Badge, Button, Empty, Field, Heading, Pagination } from './ui';
import {useServerPage,ServerPager} from './serverPaging';
import { useApp, useResource, ResourceState } from './context';

const emptyFilters = { is_read:'', kind:'', room_id:'', camera_id:'', hours:'', start:'', end:'', severity:'' };

export function Events({initialRead=''}) {
  const { home, cameras, rooms, alertTick, readEvents, readingAlertId, notify } = useApp();
  const [filters,setFilters]=useState({...emptyFilters,is_read:initialRead}),[page,setPage]=useState(1),[busy,setBusy]=useState(false);
  useEffect(()=>{setFilters(previous=>({...previous,is_read:initialRead}));setPage(1);},[initialRead]);
  const update=(key,value)=>{setFilters(previous=>({...previous,[key]:value,...(key==='room_id'?{camera_id:''}:{}),...(key==='hours'?{start:'',end:''}:key==='start'||key==='end'?{hours:''}:{})}));setPage(1);};
  function clearFilters() {
    setFilters(emptyFilters);
    setPage(1);
  }
  const query=new URLSearchParams({page:String(page),page_size:'10',...Object.fromEntries(Object.entries(filters).filter(([,value])=>value).map(([key,value])=>[key,['start','end'].includes(key)?new Date(value).toISOString():value]))});
  const resource=useResource(`/homes/${home.id}/events?${query}`,alertTick);
  function applyRead(eventId) {
    resource.update(data => data && {...data,items:data.items.map(item => !eventId || item.id === eventId ? {...item,is_read:true} : item)});
  }
  async function markRead(event){setBusy(true);try{if(await readEvents(event.id)){applyRead(event.id);notify('Đã đánh dấu sự kiện đã đọc.');}}catch(error){notify(error.message);}finally{setBusy(false);}}
  async function markAll(){setBusy(true);try{const result=await readEvents();if(result){applyRead();notify(`Đã đánh dấu ${result.read_count} sự kiện đã đọc.`);}}catch(error){notify(error.message);}finally{setBusy(false);}}
  const data=resource.data,rows=Array.isArray(data)?data.slice((page-1)*10,page*10):data?.items||[],total=Array.isArray(data)?data.length:data?.total||0;
  useEffect(()=>{if(data&&!Array.isArray(data)&&page>data.total_pages)setPage(Math.max(1,data.total_pages));},[data,page]);
  return <><Heading title="Sự kiện & cảnh báo" text="Xem bằng chứng và đánh dấu những sự kiện bạn đã đọc." action={<Button disabled={busy||!!readingAlertId} onClick={markAll}>{busy ? 'Đang lưu…' : 'Đánh dấu tất cả đã đọc'}</Button>}/>
    <div className="filters-grid event-filters">
      <Field label="Phòng"><select value={filters.room_id} onChange={e=>update('room_id',e.target.value)}><option value="">Tất cả phòng</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Camera"><select value={filters.camera_id} onChange={e=>update('camera_id',e.target.value)}><option value="">Tất cả camera</option>{cameras.filter(c=>!filters.room_id||c.room_id===filters.room_id).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Trạng thái đọc"><select value={filters.is_read} onChange={e=>update('is_read',e.target.value)}><option value="">Tất cả</option><option value="false">Chưa đọc</option><option value="true">Đã đọc</option></select></Field>
      <Field label="Loại sự kiện"><select value={filters.kind} onChange={e=>update('kind',e.target.value)}><option value="">Tất cả</option>{Object.entries(eventNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></Field>
      <Field label="Thời gian"><select value={filters.hours} onChange={e=>update('hours',e.target.value)}><option value="">Tất cả thời gian</option><option value="24">24 giờ qua</option><option value="168">7 ngày qua</option><option value="720">30 ngày qua</option></select></Field>
      <Field label="Mức cảnh báo"><select value={filters.severity} onChange={e=>update('severity',e.target.value)}><option value="">Tất cả mức độ</option><option value="info">Thông tin</option><option value="warning">Trung bình</option><option value="critical">Nghiêm trọng</option></select></Field>
      <Field label="Từ ngày giờ"><input type="datetime-local" value={filters.start} onChange={e=>update('start',e.target.value)}/></Field>
      <Field label="Đến trước ngày giờ"><input type="datetime-local" min={filters.start} value={filters.end} onChange={e=>update('end',e.target.value)}/></Field>
    </div>
    <div className="actions event-filter-actions">
      <Button kind="secondary-btn" onClick={clearFilters} disabled={!Object.values(filters).some(Boolean)}>Xóa bộ lọc</Button>
    </div>
    <ResourceState resource={resource}>{rows.map(e=><article className="panel event-live-row" key={e.id}><span className={'event-kind-icon '+(e.severity==='critical'?'critical-icon':'')}>{React.createElement(eventIcons[e.kind]||WarningCircle,{size:26})}</span><div className="event-row-copy"><a href={'#/event/'+e.id}><h2>{e.report?.title || eventNames[e.kind]}</h2></a><p>{e.room_name||rooms.find(r=>r.id===cameras.find(c=>c.id===e.camera_id)?.room_id)?.name||'Trong nhà'} · {e.camera_name||cameras.find(c=>c.id===e.camera_id)?.name||'Camera'} · {e.report?.observed || dateTime(e.observed_at)}</p>
      {e.report?.severity && <small>{e.report.severity}</small>}
      {e.report?.facts?.length > 0 && <p>{e.report.facts.slice(0, 2).map(([label, value]) => `${label} ${value}`).join(' · ')}</p>}
      <small>{e.payload.reason}</small>
      </div><Badge tone={e.is_read?'gray':e.severity==='critical'?'red':'amber'}>{e.is_read?'Đã đọc':'Chưa đọc'}</Badge>{!e.is_read&&<Button kind="secondary-btn" disabled={busy||!!readingAlertId} onClick={()=>markRead(e)}>Đánh dấu đã đọc</Button>}</article>)}{!rows.length&&<Empty icon={WarningCircle} title="Chưa có sự kiện phù hợp" text="Thử thay đổi bộ lọc hoặc khoảng thời gian."/>}<Pagination page={page} pageSize={10} total={total} onChange={setPage} label="sự kiện"/></ResourceState></>;
}

function EvidenceImage({asset}) {
  const [unavailable,setUnavailable]=useState(false);
  if(unavailable)return <div className="evidence-unavailable" role="status"><ImageSquare/><strong>Ảnh không khả dụng</strong><span>Thông tin sự kiện vẫn được lưu.</span></div>;
  return <img className="evidence-image" src={'/api/assets/'+asset.id} alt="Ảnh bằng chứng sự kiện" onError={()=>setUnavailable(true)}/>;
}

const observationLabels = {
  suspected: 'Đang nghi ngờ', abnormal: 'Vẫn bất thường',
  recovered: 'Có dấu hiệu phục hồi', unknown: 'Thiếu quan sát',
};
const severityLabels = { info: 'Thông tin', warning: 'Trung bình', critical: 'Nghiêm trọng' };
export function EventDetail({ id }) {
  const { alertTick, cameras, notify, readEvents, readingAlertId } = useApp();
  const resource = useResource('/events/' + id, alertTick);
  const updates = useServerPage('/events/' + id + '/updates', alertTick);
  return <ResourceState resource={resource}>{resource.data && <EventRecord key={id}
    record={resource.data} updates={updates} camera={cameras.find(c => c.id === resource.data.camera_id)}
    notify={notify} readEvents={readEvents} readingAlertId={readingAlertId}/>}</ResourceState>;
}

function EventDeliveryHistory({ eventId }) {
  const { home, alertTick } = useApp();
  const deliveries = useServerPage(`/homes/${home.id}/delivery-status?event_id=${encodeURIComponent(eventId)}`, alertTick);
  const mediaLabels = {sent:'Kèm bằng chứng', text_fallback:'Đã gửi chữ thay ảnh', missing:'Chưa có ảnh',
    unavailable:'Ảnh không khả dụng', consent_disabled:'Chưa có đồng ý gửi ảnh', not_requested:'Không kèm ảnh'};
  return <section className="panel spaced">
    <h2>Lịch sử thông báo</h2>
    <ResourceState resource={deliveries}>
      {deliveries.items.map(entry => {
        const status = deliveryLabel(entry.status);
        return <article className="notification-history-row" key={entry.id}>
          <div>
            <strong>{entry.channel_kind === 'email' ? 'Email' : 'Telegram'} · {entry.recipient_name}</strong>
            <p>{[dateTime(entry.delivered_at || entry.last_dispatch_at || entry.created_at),
              mediaLabels[entry.media_result], entry.last_error_code].filter(Boolean).join(' · ')}</p>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </article>;
      })}
      {!deliveries.items.length && <p>Chưa có lịch sử gửi cho sự kiện này.</p>}
      <ServerPager resource={deliveries} label="thông báo"/>
    </ResourceState>
  </section>;
}

function EventRecord({ record, updates, camera, notify, readEvents, readingAlertId }) {
  const { home } = useApp();
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const event = saved?.base === record ? saved.event : record;

  async function markRead() {
    setBusy(true);
    setError('');
    try {
      if (!await readEvents(event.id)) return;
      setSaved({ base: record, event: { ...event, is_read: true } });
      notify('Đã đánh dấu sự kiện đã đọc.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  return <>
    <Heading title={event.report?.title || eventNames[event.kind]} text={
      [event.home_name, event.room_name, event.camera_name || camera?.name,
        event.report?.observed || dateTime(event.observed_at)].filter(Boolean).join(' · ')
    }
      action={<Button kind="secondary-btn" onClick={() => go('/events')}>← Quay lại sự kiện</Button>}/>
    <div className="two-grid">
      <section className="panel">
        <h2>Bằng chứng sự kiện</h2>
        {event.evidence.length ? event.evidence.map(asset => <div key={asset.id}>
          {asset.status !== 'ready' ? <div className="evidence-unavailable" role="status"><ImageSquare/>
            <strong>{({failed:'Không thể tải bằng chứng',expired:'Bằng chứng đã hết hạn',deleted:'Bằng chứng đã được xóa',deleting:'Bằng chứng đang được xóa',uploading:'Đang tải bằng chứng',processing:'Đang xử lý bằng chứng'})[asset.status] || 'Bằng chứng chưa sẵn sàng'}</strong>
            <span>{asset.name}</span></div>
            : asset.mime.startsWith('image/') ? <EvidenceImage asset={asset}/>
            : asset.mime.startsWith('video/') ? <video className="evidence-image" src={'/api/assets/' + asset.id} controls/>
            : <a href={'/api/assets/' + asset.id}>{asset.name}</a>}
          {asset.created_at && <small>Đã lưu bằng chứng lúc {dateTime(asset.created_at)}</small>}
        </div>) : <Empty icon={ImageSquare} title="Chưa có ảnh hoặc clip" text="Cảnh báo vẫn được lưu khi thiết bị chưa gửi bằng chứng."/>}
        <p>Hệ thống nhận lúc {event.report?.received || dateTime(event.received_at)}</p>
      </section>
      <section className="panel event-info-panel">
        <h2>Thông tin sự kiện</h2>
        <Badge tone={event.is_read ? 'gray' : event.severity === 'critical' ? 'red' : 'amber'}>{event.is_read ? 'Đã đọc' : 'Chưa đọc'}</Badge>
        {event.report?.severity && <p>Mức độ · {event.report.severity}</p>}
        {event.report?.source && <p>Nguồn phát hiện · {event.report.source}</p>}
        <p>Quan sát hiện tại · {observationLabels[event.observation]}</p>
        <p>{event.payload.reason || 'Thiết bị chưa cung cấp lý do chi tiết.'}</p>
        {event.report?.facts?.length > 0 && <dl>
          {event.report.facts.map(([label, value]) => <div className="setting-row" key={label}>
            <dt>{label}</dt><dd>{value}</dd>
          </div>)}
        </dl>}
        {!event.report?.facts?.length && event.payload.duration_s != null && <p>Thời lượng quan sát · {event.payload.duration_s} giây</p>}
        {event.report?.guidance && <><h3>Hướng xử lý</h3><p>{event.report.guidance}</p></>}
        <p className="event-read-hint">{event.is_read ? 'Bạn đã đọc sự kiện này.' : 'Sự kiện chưa được bạn đánh dấu đã đọc.'}</p>
      </section>
    </div>
    <section className="panel spaced">
      <h2>Trạng thái đọc</h2>
      <div className="actions">
        {!event.is_read && <Button kind="secondary-btn" disabled={busy||!!readingAlertId} onClick={markRead}>Đánh dấu đã đọc</Button>}
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
    </section>
    {home.role === "owner" && event.report && <EventDeliveryHistory eventId={event.id}/>}
    <section className="panel spaced">
      <h2>Diễn biến quan sát</h2>
      <ResourceState resource={updates}>
        {updates.items.map(update => <article className="timeline-row observation-row" key={update.sequence}>
          <span>{dateTime(update.observed_at)} · Lần {update.sequence}</span>
          <strong>{observationLabels[update.observation]} · {severityLabels[update.severity]}</strong>
          <p>{update.payload?.reason || '—'}</p>
          <small>Nhận lúc {dateTime(update.received_at)}</small>
        </article>)}
        {!updates.error && !updates.items.length && <p>Chưa có diễn biến quan sát bổ sung.</p>}
        <ServerPager resource={updates} label="diễn biến"/>
      </ResourceState>
    </section>
  </>;
}
