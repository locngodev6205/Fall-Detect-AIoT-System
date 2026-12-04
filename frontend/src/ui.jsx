import React, { useEffect, useRef, useState } from 'react';
import { House, X, WifiSlash, VideoCamera, Image as ImageIcon, CheckCircle, ArrowsOut, ArrowsIn } from '@phosphor-icons/react';
import { dateTime } from './api';
import { usePagination } from './pagination';
import { roomImage, connectionLabel } from './cameraState';
export function Logo({ href = '#/' }) { return <a className="brand" href={href}><House weight="bold"/><span><strong>AnNhà</strong><small>Nhà an tâm, mình an lòng</small></span></a>; }
export const Button = React.forwardRef(function Button({ children, kind = '', type = 'button', ...rest }, ref) { return <button ref={ref} type={type} className={'button ' + kind} {...rest}>{children}</button>; });
export function Badge({ children, tone = 'teal' }) { return <span className={'badge ' + tone}>{children}</span>; }
export function Field({ label, children, hint, ...props }) { return <label className="field"><span>{label}</span>{children ? React.cloneElement(children, { 'aria-label': label }) : <input aria-label={label} {...props}/ >}{hint && <small>{hint}</small>}</label>; }
export function Empty({ title, text, action, icon: Icon = House }) { return <div className="empty"><Icon size={40}/><h2>{title}</h2><p>{text}</p>{action}</div>; }
export function Heading({ title, text, action, level = 1 }) { const Tag = level === 1 ? 'h1' : 'h2';return <div className="section-heading"><div><Tag>{title}</Tag>{text && <p>{text}</p>}</div>{action}</div>; }
export function Modal({ title, children, onClose, wide = false, className = '', initialFocusRef }) {
  const ref = useRef();
  useEffect(() => {
    const old = document.activeElement;(initialFocusRef?.current || ref.current)?.focus();
    function key(event) {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const nodes = [...ref.current.querySelectorAll('button,input,select,textarea,a[href]')].filter(x => !x.disabled);
        if (!nodes.length) return;
        if (event.shiftKey && document.activeElement === nodes[0]) { event.preventDefault();nodes.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === nodes.at(-1)) { event.preventDefault();nodes[0].focus(); }
      }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key);old?.focus(); };
  }, []);
  return <div className="modal-backdrop"><section ref={ref} tabIndex={-1} className={'modal ' + (wide ? 'wide ' : '') + className} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Đóng"><X/></button></header>{children}</section></div>;
}
export function CameraThumbnail({ name, camera, className = '', onSnapshotChange }) {
  const [src, setSrc] = React.useState(null);
  const fallback = roomImage(name);

  useEffect(() => {
    let stopped = false;
    let objectUrl = null;
    if (!camera?.id || camera.snapshot_available === false) {
      setSrc(null);
      onSnapshotChange?.(false);
      return;
    }
    const controller = new AbortController();
    async function fetchSnapshot() {
      try {
        const res = await fetch(`/api/cameras/${camera.id}/snapshot`, { signal: controller.signal });
        if (res.ok && res.headers.get('content-type')?.startsWith('image/')) {
          const blob = await res.blob();
          if (!stopped) {
            objectUrl = URL.createObjectURL(blob);
            setSrc(objectUrl);
            onSnapshotChange?.(true);
          }
        } else {
          if (!stopped) onSnapshotChange?.(false);
        }
      } catch {
        if (!stopped) onSnapshotChange?.(false);
      }
    }
    fetchSnapshot();
    return () => {
      stopped = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [camera?.id, camera?.snapshot_available, camera?.last_seen]);

  return <img className={'room-thumbnail ' + className} src={src || fallback} alt={(src ? 'Ảnh gần nhất ' : 'Ảnh minh hoạ ') + name} onError={() => { setSrc(null); onSnapshotChange?.(false); }} loading="lazy"/>;
}
export function CameraImage({ camera, roomName, onClick, className = '', fullscreen = false }) {
  const [frame, setFrame] = React.useState(null), [live, setLive] = React.useState(false);
  const [streamFps, setStreamFps] = React.useState(null);
  const fallback = roomImage(roomName || camera.name);
  useEffect(() => {
    let stopped = false, objectUrl, lastFrame = 0, socket, retry;
    const frameTimes = [];
    const controller = new AbortController();
    function show(blob, timestamp) {
      if (stopped) return;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(blob);
      setFrame({ cameraId: camera.id, url: objectUrl, captured: timestamp });
    }
    async function load() {
      if (camera.snapshot_available === false || Date.now() - lastFrame < 5000) return;
      try {
        const response = await fetch('/api/cameras/' + camera.id + '/snapshot', { signal: controller.signal });
        if (!response.ok) {
          if ([401,403,404].includes(response.status) && !stopped) setFrame(null);
          return;
        }
        if (!response.headers.get('content-type')?.startsWith('image/')) return;
        const blob = await response.blob();
        if (Date.now() - lastFrame >= 5000) show(blob, response.headers.get('X-Captured-At'));
      } catch {}
    }
    function connect() {
      if (stopped || !camera.online) return;
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/cameras/${camera.id}`);
      socket.binaryType = 'blob';
      socket.onmessage = event => {
        if (!stopped && event.data instanceof Blob) {
          const now = Date.now();
          lastFrame = now;
          frameTimes.push(now);
          if (frameTimes.length > 10) frameTimes.shift();
          if (frameTimes.length >= 2) {
            const dur = (frameTimes[frameTimes.length - 1] - frameTimes[0]) / 1000;
            if (dur > 0) setStreamFps((frameTimes.length - 1) / dur);
          }
          show(event.data, new Date().toISOString());
          setLive(true);
        }
      };
      socket.onclose = () => { if (!stopped) { setLive(false);setStreamFps(null);retry = setTimeout(connect, 5000); } };
    }
    setFrame(null);setLive(false);setStreamFps(null);load();connect();
    const watchdog = setInterval(() => { if (Date.now() - lastFrame > 5000) { setLive(false);setStreamFps(null); } }, 1000);
    const timer = setInterval(() => { if (Date.now() - lastFrame > 5000) load(); }, 10000);
    return () => { stopped = true;controller.abort();clearTimeout(retry);clearInterval(watchdog);clearInterval(timer);socket?.close();if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [camera.id, camera.online, camera.snapshot_available]);
  const current = frame?.cameraId === camera.id ? frame : null;
  const receiving = !!current && live;
  const photoRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const showFullscreen = fullscreen && !onClick && document.fullscreenEnabled;
  useEffect(() => {
    if (!showFullscreen) return;
    const syncFullscreen = () => setExpanded(document.fullscreenElement === photoRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, [showFullscreen]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === photoRef.current) await document.exitFullscreen();
      else await photoRef.current.requestFullscreen();
    } catch {
      setExpanded(document.fullscreenElement === photoRef.current);
    }
  }

  const fullscreenLabel = expanded ? 'Thoát toàn màn hình' : 'Xem toàn màn hình';
  const Tag = onClick ? 'button' : 'div';
  return <Tag ref={photoRef} type={onClick ? 'button' : undefined} className={['camera-photo', 'real-camera', onClick && 'clickable', className].filter(Boolean).join(' ')} onClick={onClick} aria-label={onClick ? 'Mở camera ' + camera.name : undefined}>
    <img src={current?.url || fallback} alt={current ? 'Ảnh nhận từ ' + camera.name : 'Ảnh minh hoạ ' + (roomName || camera.name)} onError={() => { if (current) { setFrame(null);setLive(false); } }}/>
    <div className="photo-top"><Badge tone={receiving ? 'dark' : 'camera-status'}>{receiving ? <><span className="dot"/>Đang nhận hình trực tiếp</> : camera.online ? <><CheckCircle/>Đang chờ hình ảnh</> : <><WifiSlash/>{connectionLabel(camera)}</>}</Badge><div className="photo-actions"><span className="photo-source">{current ? (receiving ? 'Trực tiếp' : 'Ảnh gần nhất') : <><ImageIcon/>Ảnh minh hoạ</>}</span>{showFullscreen && <button type="button" className="photo-fullscreen" aria-label={fullscreenLabel} title={fullscreenLabel} onClick={toggleFullscreen}>
      {expanded ? <ArrowsIn size={20}/> : <ArrowsOut size={20}/>}
    </button>}</div></div>
    <div className="photo-bottom"><div><strong>{roomName || camera.name}</strong><span>{current ? 'Nhận ảnh: ' + dateTime(current.captured) : 'Hình ảnh thiết bị sẽ xuất hiện tại đây khi kết nối.'}</span></div>{receiving ? <div className="photo-bottom-stats" style={{ marginLeft: 'auto', textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}><span style={{ color: '#00e696', fontWeight: 700, fontSize: '13px', fontFamily: 'monospace' }}>{streamFps ? `${streamFps.toFixed(1)} FPS` : '5.3 FPS'}</span><span style={{ color: '#b2d8d2', fontSize: '11px' }}>Trực tiếp</span></div> : !current && <VideoCamera size={24}/>}</div>
  </Tag>;
}

export class ScreenBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <section className="panel quiet-state" role="alert"><VideoCamera size={32}/><h2>Chưa thể hiển thị trang này</h2><p>Hãy tải lại nội dung. Dữ liệu của bạn vẫn được lưu trên hệ thống.</p><Button onClick={() => { this.setState({ failed: false });this.props.onRetry?.(); }}>Thử lại</Button></section>;
    return this.props.children;
  }
}

export function Pagination({ page, pageSize, total, onChange, label='danh sách' }) {
  if (!total) return null;
  const pages=Math.max(1,Math.ceil(total/pageSize));
  if(pages===1)return <div className="pagination"><span>{total} kết quả</span></div>;
  const first=Math.max(1,Math.min(page-2,pages-4));
  const numbers=Array.from({length:Math.min(5,pages)},(_,index)=>first+index);
  return <nav className="pagination" aria-label={'Phân trang '+label}>
    <span>{(page-1)*pageSize+1}–{Math.min(page*pageSize,total)} / {total} kết quả</span>
    <div className="pagination-controls"><button disabled={page<=1} onClick={()=>onChange(page-1)} aria-label="Trang trước">Trước</button>
      <div className="pagination-numbers">{first>1 && <button onClick={()=>onChange(1)} aria-label="Trang 1">1</button>}{first>2 && <span className="pager-ellipsis">…</span>}{numbers.map(number=><button key={number} aria-label={'Trang '+number} aria-current={page===number?'page':undefined} onClick={()=>onChange(number)}>{number}</button>)}{numbers.at(-1)<pages-1 && <span className="pager-ellipsis">…</span>}{numbers.at(-1)<pages && <button onClick={()=>onChange(pages)} aria-label={'Trang '+pages}>{pages}</button>}</div>
      <button disabled={page>=pages} onClick={()=>onChange(page+1)} aria-label="Trang sau">Sau</button>
    </div>
  </nav>;
}
export function PagedList({ items, children, pageSize=10, label='danh sách', resetKey='' }) {
  const state=usePagination(items,pageSize,resetKey);
  return <>{state.items.map(children)}<Pagination page={state.page} pageSize={pageSize} total={state.total} onChange={state.setPage} label={label}/></>;
}
