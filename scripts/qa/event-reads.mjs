/** Read receipts UX regression against a built frontend; APIs use isolated fixtures. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE_URL||'http://127.0.0.1:5199';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
  for (const {fail,popover} of [{fail:false,popover:false},{fail:true,popover:false},{fail:false,popover:true}]) {
    const context=await browser.newContext();
    const page=await context.newPage(), requests=[], errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const events=Array.from({length:23},(_,i)=>({id:`e${i}`,camera_id:'c1',kind:'device',severity:'warning',status:i%2?'ACKNOWLEDGED':'OPEN',is_read:false,observed_at:'2026-12-09T01:00:00Z',payload:{reason:'Mất kết nối'},evidence:[]}));
    let release, sent;
    const pending=new Promise(resolve=>{release=resolve;});
    const writeStarted=new Promise(resolve=>{sent=resolve;});
    const home={id:'h1',name:'Nhà minh hoạ',role:'owner'};
    await context.route('**/api/**',async route=>{
      const url=new URL(route.request().url()), path=url.pathname.slice(4);
      requests.push(`${route.request().method()} ${path}`);
      let json;
      if(path==='/auth/me') json={user:{id:'u1',name:'Chủ nhà',email:'fixture@example.com'},csrf:'fixture'};
      else if(path==='/homes') json=[home];
      else if(path==='/homes/h1/rooms') json=[{id:'r1',name:'Phòng khách'}];
      else if(path==='/homes/h1/cameras') json=[{id:'c1',room_id:'r1',name:'Camera',permissions:{view:true,events:true}}];
      else if(path==='/homes/h1/active-events') json={count:23,unread_count:events.filter(e=>!e.is_read).length,items:events.slice(0,5),as_of:new Date().toISOString()};
      else if(path==='/homes/h1/events/read-all') {
        sent();await pending;
        if(fail) return route.fulfill({status:503,json:{detail:'Mất kết nối, thử lại'}});
        events.forEach(e=>{e.is_read=true;});json={read_count:23};
      }
      else if(path==='/homes/h1/events') {
        const filtered=events.filter(e=>!url.searchParams.has('is_read')||String(e.is_read)===url.searchParams.get('is_read'));
        const page=Number(url.searchParams.get('page')||1);
        json={items:filtered.slice((page-1)*10,page*10),total:filtered.length,total_pages:Math.max(1,Math.ceil(filtered.length/10))};
      }
      else if(path==='/events/e0') json=events[0];
      else if(path==='/events/e0/updates'||path==='/homes/h1/delivery-status') json={items:[],total:0,total_pages:1};
      else throw new Error(`Unexpected fixture request ${path}`);
      return route.fulfill({json});
    });
    await page.goto(base+'/#/events');
    await page.getByRole('heading',{name:'Sự kiện & cảnh báo'}).waitFor();
    await page.locator('.event-live-row').first().waitFor();
    assert.equal(await page.getByRole('button',{name:/an toàn|báo động giả|tiếp nhận/i}).count(),0);
    const cameraRequests=requests.filter(r=>r.endsWith('/cameras')).length;
    if(popover) {
      await page.getByRole('button',{name:'Thông báo, 23 chưa đọc',exact:true}).click();
      await page.locator('.alert-popover-read-all').click();
    } else await page.getByRole('button',{name:'Đánh dấu tất cả đã đọc',exact:true}).click();
    await writeStarted;
    assert.equal(await page.getByRole('button',{name:'Đang lưu…',exact:true}).isDisabled(),true);
    assert.equal(await page.locator('.event-live-row').count(),10);
    release();
    if(fail) {
      await page.getByRole('status').filter({hasText:'Mất kết nối, thử lại'}).waitFor();
      assert.equal(await page.locator('.event-live-row').getByRole('button',{name:'Đánh dấu đã đọc',exact:true}).count(),10);
    } else {
      await page.waitForFunction(()=>document.querySelectorAll('.event-live-row .badge').length===10 && [...document.querySelectorAll('.event-live-row .badge')].every(el=>el.textContent==='Đã đọc'));
      assert.equal(await page.locator('.alert-count').count(),0);
      assert.equal(requests.filter(r=>r.endsWith('/cameras')).length,cameraRequests);
      assert.equal(requests.filter(r=>r==='POST /homes/h1/events/read-all').length,1);
      assert.ok(requests.filter(r=>r==='GET /homes/h1/events').length<=2,'Only one list refresh after the write');
      await page.getByLabel('Trạng thái đọc').selectOption('false');
      await page.getByRole('heading',{name:'Chưa có sự kiện phù hợp'}).waitFor();
      await page.goto(base+'/#/event/e0');
      await page.getByRole('heading',{name:'Trạng thái đọc'}).waitFor();
      assert.equal(await page.getByRole('button',{name:/an toàn|báo động giả|tiếp nhận/i}).count(),0);
    }
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(fail?'PASS: failed bulk save keeps unread state and allows retry':'PASS: bulk save updates list and badge, without reload or request storm; unread filter and detail work');
  }
} finally {await browser.close();}
