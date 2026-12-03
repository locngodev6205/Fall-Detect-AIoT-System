"""Authenticated business API; physical execution is acknowledged only by device APIs."""
from datetime import datetime, timezone
import json
import os
import secrets
import sqlite3
import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from . import device_pairing
from .web_queries import page_result, time_range
from . import db, models as m, services as svc
from .security import COOKIE, SESSION_SECONDS, active_rights, camera_access, device, digest, effective_camera_permissions, membership, password_hash, password_matches, public_user, throttle, user, verification_code_digest, reset_code_digest

router=APIRouter(prefix='/api')
Current=Annotated[dict,Depends(user)]
Device=Annotated[dict,Depends(device)]


def client_key(request):
    return request.client.host if request.client else 'unknown'


def check_scopes(conn,home_id,scopes):
    available={r[0] for r in conn.execute('SELECT id FROM cameras WHERE home_id=? AND claimed=1',(home_id,))}
    if not set(scopes)<=available: raise HTTPException(422,'Phạm vi chứa camera không thuộc nhà.')


def payload_rights(payload,camera_id):
    return payload.rights_for_camera(camera_id).model_dump()


def aggregate_rights(payload):
    if not payload.camera_permissions: return dict(payload.rights)
    return {key:any(payload_rights(payload,camera).get(key,False) for camera in payload.scopes) for key in ('audio','schedules')}


def store_camera_grants(conn,home_id,user_id,payload):
    conn.execute('DELETE FROM camera_grants WHERE home_id=? AND user_id=?',(home_id,user_id))
    for camera in payload.scopes:
        rights=payload_rights(payload,camera) if payload.role=='caregiver' else {'audio':False,'schedules':False}
        conn.execute('''INSERT INTO camera_grants(home_id,camera_id,user_id,can_view,can_handle_events,can_play_audio,can_edit_reminders)
            VALUES(?,?,?,1,?,?,?)''',(home_id,camera,user_id,int(payload.role=='caregiver'),int(rights['audio']),int(rights['schedules'])))


def store_invitation_grants(conn,home_id,invitation_id,payload):
    for camera in payload.scopes:
        rights=payload_rights(payload,camera) if payload.role=='caregiver' else {'audio':False,'schedules':False}
        conn.execute('''INSERT INTO invitation_camera_grants(home_id,invitation_id,camera_id,can_handle_events,can_play_audio,can_edit_reminders)
            VALUES(?,?,?,?,?,?)''',(home_id,invitation_id,camera,int(payload.role=='caregiver'),int(rights['audio']),int(rights['schedules'])))


def close_sockets(home_id):
    # Any membership/permission change terminates current sessions on this home.
    return [(socket,token) for socket,(token,home) in tuple(svc.connections.items()) if home==home_id]


def asset_camera_access(conn,row,user_id,action='view'):
    if action=='manage' or not row['mime'].startswith('audio/'):
        return camera_access(conn,row['camera_id'],user_id,action,historical=True)
    try:
        return camera_access(conn,row['camera_id'],user_id,'audio',historical=True)
    except HTTPException as error:
        if error.status_code!=403: raise
        return camera_access(conn,row['camera_id'],user_id,'schedules',historical=True)


@router.post('/auth/register',status_code=201)
def register(payload:m.Register,request:Request):
    throttle('register:'+client_key(request),5,3600)
    user_id=db.uid()
    hashed=password_hash(payload.password)
    with db.connect() as conn:
        if conn.execute('SELECT 1 FROM users WHERE email=?',(payload.email,)).fetchone(): raise HTTPException(409,'Email đã được đăng ký.')
        conn.execute('INSERT INTO users VALUES(?,?,?,?,0,?)',(user_id,payload.email,payload.name.strip(),hashed,db.now()))
        svc.queue_email(conn,{'id':user_id,'email':payload.email,'name':payload.name},'verify')
    return {'message':'Đã tạo tài khoản. Vui lòng mở email để xác minh.'}


@router.post('/auth/verify')
def verify(payload:m.VerifyEmail,request:Request):
    if payload.code:
        throttle('verify-code:'+client_key(request),5,900)
    token_hash=verification_code_digest(payload.code) if payload.code else digest(payload.token)
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute("SELECT * FROM email_tokens WHERE token_hash=? AND purpose='verify' AND expires>?",(token_hash,time.time())).fetchone()
        if not row: raise HTTPException(400,'Mã xác minh hoặc liên kết không hợp lệ, đã dùng hoặc hết hạn.')
        conn.execute('UPDATE users SET verified=1 WHERE id=?',(row['user_id'],))
        conn.execute('DELETE FROM email_tokens WHERE token_hash=?',(token_hash,))
    return {'message':'Email đã được xác minh. Bạn có thể đăng nhập.'}


@router.post('/auth/resend')
def resend(payload:m.Email,request:Request):
    throttle('resend:'+client_key(request),5,3600)
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM users WHERE email=? AND verified=0',(payload.email,)).fetchone()
        if row: svc.queue_email(conn,row,'verify')
    return {'message':'Nếu tài khoản cần xác minh, hệ thống sẽ gửi hướng dẫn qua email.'}


@router.post('/auth/login')
def login(payload:m.Login,request:Request,response:Response):
    throttle('login-ip:'+client_key(request),50,900)
    throttle('login-user:'+payload.email,10,900)
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM users WHERE email=?',(payload.email,)).fetchone()
        stored=row['password'] if row else password_hash('dummy-password-do-not-use')
        if not password_matches(payload.password,stored) or not row: raise HTTPException(401,'Email hoặc mật khẩu không đúng.')
        if not row['verified']: raise HTTPException(403,'Vui lòng xác minh email trước khi đăng nhập.')
        token=secrets.token_urlsafe(40);csrf=secrets.token_urlsafe(32)
        conn.execute('INSERT INTO sessions VALUES(?,?,?,?)',(digest(token),row['id'],csrf,time.time()+SESSION_SECONDS))
        conn.execute('DELETE FROM rate_limits WHERE key=?',(digest('login-user:'+payload.email),))
    response.set_cookie(COOKIE,token,max_age=SESSION_SECONDS,httponly=True,secure=os.getenv('COOKIE_SECURE','false')=='true',samesite='lax',path='/')
    return {'user':public_user(row),'csrf':csrf}


@router.post('/auth/native/login')
def native_login(payload:m.Login,request:Request,response:Response):
    from .native_sessions import native_login_result
    # Reuse password verification, verified-email requirement, throttling and session creation.
    return native_login_result(login(payload,request,response),response,SESSION_SECONDS)


@router.get('/auth/me')
def me(current:Current):
    return {'user':public_user(current),'csrf':current['csrf']}


@router.post('/auth/logout')
async def logout(current:Current,response:Response):
    with db.connect() as conn: conn.execute('DELETE FROM sessions WHERE token_hash=?',(current['token_hash'],))
    response.delete_cookie(COOKIE,path='/')
    await svc.revalidate_connections()
    return {'message':'Đã đăng xuất.'}


@router.post('/auth/forgot')
def forgot(payload:m.Email,request:Request):
    throttle('forgot:'+client_key(request),5,3600)
    throttle('forgot-email:'+payload.email,3,900)
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM users WHERE email=?',(payload.email,)).fetchone()
        if row: svc.queue_email(conn,row,'reset')
    return {'message':'Nếu email đã đăng ký, hệ thống sẽ gửi mã đặt lại mật khẩu.'}

def reset_limits(payload,request):
    throttle('reset:'+client_key(request),20,900)
    if payload.email: throttle('reset-email:'+payload.email,10,900)

def reset_record(conn,payload):
    hashed=reset_code_digest(payload.email,payload.code) if payload.code else digest(payload.token)
    row=conn.execute("SELECT * FROM email_tokens WHERE token_hash=? AND purpose='reset' AND expires>?",(hashed,time.time())).fetchone()
    if not row: raise HTTPException(400,'Mã hoặc yêu cầu đặt lại mật khẩu không hợp lệ, đã dùng hoặc hết hạn.')
    return row

@router.post('/auth/reset/check')
def check_reset(payload:m.ResetCredential,request:Request):
    reset_limits(payload,request)
    with db.connect() as conn: reset_record(conn,payload)
    return {'message':'Mã hợp lệ. Hãy nhập mật khẩu mới.'}

@router.post('/auth/reset')
async def reset(payload:m.Reset,request:Request):
    reset_limits(payload,request)
    hashed=password_hash(payload.password)
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE');row=reset_record(conn,payload)
        conn.execute('UPDATE users SET password=? WHERE id=?',(hashed,row['user_id']))
        conn.execute('DELETE FROM sessions WHERE user_id=?',(row['user_id'],))
        conn.execute("DELETE FROM email_tokens WHERE user_id=? AND purpose='reset'",(row['user_id'],))
    await svc.revalidate_connections()
    return {'message':'Đã đổi mật khẩu và kết thúc các phiên cũ. Bạn có thể đăng nhập bằng mật khẩu mới.'}

@router.patch('/account')
def profile(payload:m.Name,current:Current):
    with db.connect() as conn: conn.execute('UPDATE users SET name=? WHERE id=?',(payload.name,current['id']))
    return {'name':payload.name}


@router.get('/homes')
def homes(current:Current):
    with db.connect() as conn:
        rows=conn.execute('SELECT h.*,m.role,m.scopes,m.rights FROM homes h JOIN memberships m ON m.home_id=h.id WHERE m.user_id=? ORDER BY h.name',(current['id'],)).fetchall()
    return [{**dict(r),'settings':json.loads(r['settings']) if r['role']=='owner' else {},'scopes':json.loads(r['scopes']),'rights':active_rights(r['rights'])} for r in rows]


@router.post('/homes',status_code=201)
def create_home(payload:m.Home,current:Current):
    home_id=db.uid()
    with db.connect() as conn:
        conn.execute('INSERT INTO homes(id,name,timezone) VALUES(?,?,?)',(home_id,payload.name,payload.timezone))
        conn.execute('INSERT INTO memberships(home_id,user_id,role) VALUES(?,?,?)',(home_id,current['id'],'owner'))
        db.audit(conn,home_id,current['id'],'home.create',home_id)
    return {'id':home_id,**payload.model_dump()}


@router.patch('/homes/{home_id}')
def update_home(home_id:str,payload:m.Home,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        conn.execute('UPDATE homes SET name=?,timezone=? WHERE id=?',(payload.name,payload.timezone,home_id))
        db.audit(conn,home_id,current['id'],'home.update',home_id)
    return {'id':home_id,**payload.model_dump()}


@router.get('/homes/{home_id}/rooms')
def rooms(home_id:str,current:Current):
    with db.connect() as conn:
        member=membership(conn,home_id,current['id'])
        rows=[dict(r) for r in conn.execute('SELECT * FROM rooms WHERE home_id=? ORDER BY name',(home_id,))]
        if member['role']!='owner':
            allowed={c['room_id'] for c in svc.visible_cameras(conn,home_id,current['id'])}
            rows=[r for r in rows if r['id'] in allowed]
    return rows


@router.post('/homes/{home_id}/rooms',status_code=201)
def create_room(home_id:str,payload:m.Name,current:Current):
    room_id=db.uid()
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        conn.execute('INSERT INTO rooms VALUES(?,?,?)',(room_id,home_id,payload.name))
        db.audit(conn,home_id,current['id'],'room.create',room_id)
    return {'id':room_id,'home_id':home_id,'name':payload.name}


@router.patch('/homes/{home_id}/rooms/{room_id}')
def update_room(home_id:str,room_id:str,payload:m.Name,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        result=conn.execute('UPDATE rooms SET name=? WHERE id=? AND home_id=?',(payload.name,room_id,home_id))
        if result.rowcount!=1: raise HTTPException(404,'Không tìm thấy phòng.')
        db.audit(conn,home_id,current['id'],'room.update',room_id)
    return {'id':room_id,'name':payload.name}


@router.get('/homes/{home_id}/cameras')
def cameras(home_id:str,current:Current):
    with db.connect() as conn: return svc.visible_cameras(conn,home_id,current['id'])


@router.post('/device/pairing-ticket')
def pairing_ticket(request: Request):
    return device_pairing.issue_ticket(request.headers.get('authorization', ''))


@router.post('/homes/{home_id}/cameras/claim',status_code=201)
def claim(home_id:str,payload:m.Claim,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        throttle('claim:'+current['id'],10,900)
        # Single transaction prevents two accounts from claiming the same code.
        conn.execute('BEGIN IMMEDIATE')
        ticket = device_pairing.read_ticket(payload.code)
        if ticket:
            device_id, token_hash = ticket
            conn.execute(
                'INSERT INTO cameras(id,name,token_hash) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING',
                (device_id, payload.name, token_hash.hex()),
            )
            camera = conn.execute(
                'SELECT * FROM cameras WHERE id=? AND token_hash=? AND (claimed=1 OR home_id IS NULL)',
                (device_id, token_hash.hex()),
            ).fetchone()
        else:
            camera=conn.execute('SELECT * FROM cameras WHERE pair_hash=? AND pair_expires>?',(digest(payload.code),time.time())).fetchone()
        if not camera: raise HTTPException(400,'Mã ghép nối sai, hết hạn hoặc đã được sử dụng.')
        if camera['claimed']:
            if (camera['home_id'], camera['room_id'], camera['name']) == (home_id, payload.room_id, payload.name):
                return svc.camera_public(camera)
            raise HTTPException(400,'Mã ghép nối sai, hết hạn hoặc đã được sử dụng.')
        if not conn.execute('SELECT 1 FROM rooms WHERE id=? AND home_id=?',(payload.room_id,home_id)).fetchone(): raise HTTPException(422,'Phòng không thuộc nhà.')
        conn.execute('UPDATE cameras SET home_id=?,room_id=?,name=?,claimed=1 WHERE id=?',(home_id,payload.room_id,payload.name,camera['id']))
        svc.revision(conn,camera['id'])
        db.audit(conn,home_id,current['id'],'camera.claim',camera['id'])
        return svc.camera_public(conn.execute('SELECT * FROM cameras WHERE id=?',(camera['id'],)).fetchone())


@router.delete('/cameras/{camera_id}')
async def remove_camera(camera_id:str,current:Current):
    with db.connect() as conn:
        camera=camera_access(conn,camera_id,current['id'],'manage')
        # Rotate credential and mark unclaimed; retain history under original home.
        conn.execute('UPDATE cameras SET claimed=0,token_hash=?,pair_hash=NULL,last_seen=NULL WHERE id=?',(digest(secrets.token_urlsafe(40)),camera_id))
        conn.execute("UPDATE commands SET status='expired' WHERE camera_id=? AND status IN ('pending','accepted')",(camera_id,))
        db.audit(conn,camera['home_id'],current['id'],'camera.remove',camera_id)
    for socket,_ in close_sockets(camera['home_id']):
        svc.connections.pop(socket,None)
        await socket.close(code=1008)
    await svc.revalidate_connections()
    return {'message':'Đã gỡ thiết bị và vô hiệu thông tin xác thực cũ.'}


@router.get('/homes/{home_id}/members')
def members(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        result=[]
        for row in conn.execute('SELECT u.id,u.name,u.email,m.role,m.scopes,m.rights FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.home_id=?',(home_id,)):
            item={**dict(row),'scopes':json.loads(row['scopes']),'rights':active_rights(row['rights'])}
            item['camera_permissions']=effective_camera_permissions(conn,home_id,row['id'])
            result.append(item)
        return result


@router.patch('/homes/{home_id}/members/{user_id}')
async def update_member(home_id:str,user_id:str,payload:m.Access,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        old=membership(conn,home_id,user_id)
        if old['role']=='owner': raise HTTPException(409,'Không thay đổi chủ nhà bằng thao tác này.')
        check_scopes(conn,home_id,payload.scopes)
        conn.execute('UPDATE memberships SET role=?,scopes=?,rights=? WHERE home_id=? AND user_id=?',(payload.role,db.dumps(payload.scopes),db.dumps(aggregate_rights(payload)),home_id,user_id))
        store_camera_grants(conn,home_id,user_id,payload)
        db.audit(conn,home_id,current['id'],'member.update',user_id)
    for socket,_ in close_sockets(home_id):
        svc.connections.pop(socket,None);await socket.close(code=1008)
    await svc.revalidate_connections()
    return {'message':'Đã cập nhật quyền.'}


@router.delete('/homes/{home_id}/members/{user_id}')
async def remove_member(home_id:str,user_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        target=membership(conn,home_id,user_id)
        if target['role']=='owner': raise HTTPException(409,'Không thể thu hồi chủ nhà.')
        conn.execute('DELETE FROM memberships WHERE home_id=? AND user_id=?',(home_id,user_id))
        conn.execute("UPDATE invitations SET status='revoked' WHERE home_id=? AND email=(SELECT email FROM users WHERE id=?) AND status='pending'",(home_id,user_id))
        db.audit(conn,home_id,current['id'],'member.revoke',user_id)
    await svc.revalidate_connections()
    return {'message':'Đã thu hồi quyền.'}


@router.get('/homes/{home_id}/invitations')
def invitations(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        return [{k:r[k] for k in ('id','email','role','expires','status')} for r in conn.execute('SELECT * FROM invitations WHERE home_id=? ORDER BY created_at DESC',(home_id,))]


@router.post('/homes/{home_id}/invitations',status_code=201)
def invite(home_id:str,payload:m.Invite,current:Current):
    token=secrets.token_urlsafe(32);inv_id=db.uid()
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        throttle('invite:'+current['id'],20,3600)
        check_scopes(conn,home_id,payload.scopes)
        conn.execute('INSERT INTO invitations VALUES(?,?,?,?,?,?,?,?,?,?)',(inv_id,home_id,payload.email,payload.role,db.dumps(payload.scopes),db.dumps(aggregate_rights(payload)),digest(token),time.time()+7*86400,'pending',db.now()))
        store_invitation_grants(conn,home_id,inv_id,payload)
        base=os.getenv('PUBLIC_URL','http://localhost:8188').rstrip('/')
        conn.execute('INSERT INTO mail_jobs(id,recipient,subject,body,created_at) VALUES(?,?,?,?,?)',(db.uid(),payload.email,'Lời mời tham gia AnNhà',f"Mở lời mời: {base}/#/invitation?token={token}",db.now()))
        db.audit(conn,home_id,current['id'],'invitation.create',inv_id)
    return {'id':inv_id,'message':'Đã tạo lời mời và xếp hàng gửi email.'}


@router.get('/invitations/{token}')
def invitation(token:str,current:Current):
    with db.connect() as conn:
        row=conn.execute('SELECT i.*,h.name AS home_name FROM invitations i JOIN homes h ON h.id=i.home_id WHERE token_hash=?',(digest(token),)).fetchone()
        if not row or row['email']!=current['email']: raise HTTPException(404,'Không tìm thấy lời mời cho tài khoản này.')
        grants=conn.execute('SELECT camera_id,can_play_audio,can_edit_reminders FROM invitation_camera_grants WHERE invitation_id=?',(row['id'],)).fetchall()
        camera_permissions={g['camera_id']:{'audio':bool(g['can_play_audio']),'schedules':bool(g['can_edit_reminders'])} for g in grants}
        return {**{k:row[k] for k in ('id','home_id','home_name','role','scopes','expires','status')},'rights':db.dumps(active_rights(row['rights'])),'camera_permissions':camera_permissions}


@router.post('/invitations/{token}/accept')
def accept_invite(token:str,current:Current):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute("SELECT * FROM invitations WHERE token_hash=? AND status='pending' AND expires>?",(digest(token),time.time())).fetchone()
        if not row or row['email']!=current['email']: raise HTTPException(400,'Lời mời hết hạn hoặc không thuộc tài khoản này.')
        check_scopes(conn,row['home_id'],json.loads(row['scopes']))
        existing=conn.execute('SELECT 1 FROM memberships WHERE home_id=? AND user_id=?',(row['home_id'],current['id'])).fetchone()
        if existing: raise HTTPException(409,'Bạn đã là thành viên. Chủ nhà có thể sửa quyền trong trang thành viên.')
        conn.execute('INSERT INTO memberships VALUES(?,?,?,?,?)',(row['home_id'],current['id'],row['role'],row['scopes'],row['rights']))
        conn.execute('''INSERT INTO camera_grants(home_id,camera_id,user_id,can_view,can_handle_events,can_play_audio,can_edit_reminders)
            SELECT home_id,camera_id,?,1,can_handle_events,can_play_audio,can_edit_reminders FROM invitation_camera_grants WHERE invitation_id=?''',(current['id'],row['id']))
        conn.execute("UPDATE invitations SET status='revoked' WHERE home_id=? AND email=? AND status='pending'",(row['home_id'],row['email']))
        conn.execute("UPDATE invitations SET status='accepted' WHERE id=?",(row['id'],))
        db.audit(conn,row['home_id'],current['id'],'invitation.accept',row['id'])
    return {'home_id':row['home_id']}


@router.post('/invitations/{token}/decline')
def decline_invite(token:str,current:Current):
    with db.connect() as conn:
        result=conn.execute("UPDATE invitations SET status='declined' WHERE token_hash=? AND email=? AND status='pending' AND expires>?",(digest(token),current['email'],time.time()))
        if result.rowcount!=1: raise HTTPException(404,'Không có lời mời hợp lệ cho tài khoản này.')
    return {'message':'Đã từ chối lời mời.'}


@router.delete('/homes/{home_id}/invitations/{invitation_id}')
def revoke_invite(home_id:str,invitation_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        result=conn.execute("UPDATE invitations SET status='revoked' WHERE id=? AND home_id=? AND status='pending'",(invitation_id,home_id))
        if result.rowcount!=1: raise HTTPException(404,'Không có lời mời đang chờ.')
        db.audit(conn,home_id,current['id'],'invitation.revoke',invitation_id)
    return {'message':'Đã thu hồi lời mời.'}


@router.get('/cameras/{camera_id}/config')
def config(camera_id:str,current:Current):
    with db.connect() as conn:
        camera=camera_access(conn,camera_id,current['id'])
        row=conn.execute('SELECT * FROM configurations WHERE camera_id=? ORDER BY version DESC LIMIT 1',(camera_id,)).fetchone()
        return {'desired_version':camera['desired_version'],'applied_version':camera['applied_version'],'error':camera['config_error'],'payload':svc.current_config_payload(json.loads(row['payload']) if row else {})}


@router.get('/cameras/{camera_id}/audio-output')
def get_audio_output(camera_id: str, current: Current):
    with db.connect() as conn:
        camera = camera_access(conn, camera_id, current['id'])
        row = conn.execute('SELECT payload FROM configurations WHERE camera_id=? ORDER BY version DESC LIMIT 1',
                           (camera_id,)).fetchone()
    payload = json.loads(row['payload']) if row else {}
    capabilities = json.loads(camera['capabilities'])
    online = bool(camera['last_seen'] and (datetime.now(timezone.utc) - datetime.fromisoformat(camera['last_seen'])).total_seconds() < 45)
    return svc.audio_output_state(payload, capabilities, camera['desired_version'], camera['applied_version'], online, camera['config_error'])


@router.put('/cameras/{camera_id}/audio-output')
def put_audio_output(camera_id: str, payload: m.AudioOutputSettings, current: Current):
    patch = {'audio_output': payload.mode}
    if payload.volume is not None:
        patch['audio_volume'] = payload.volume
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        camera = camera_access(conn, camera_id, current['id'], 'audio')
        svc.revision(conn, camera_id, patch)
        db.audit(conn, camera['home_id'], current['id'], 'camera.audio_output', camera_id)
    return get_audio_output(camera_id, current)


@router.get('/cameras/{camera_id}/smart-modes')
def get_smart_modes(camera_id:str,current:Current):
    with db.connect() as conn:
        camera=camera_access(conn,camera_id,current['id'])
        row=conn.execute('SELECT * FROM configurations WHERE camera_id=? ORDER BY version DESC LIMIT 1',(camera_id,)).fetchone()
        payload=svc.current_config_payload(json.loads(row['payload']) if row else {})
        return {'camera_id':camera_id,'desired_version':camera['desired_version'],'applied_version':camera['applied_version'],'smart_modes':payload['smart_modes']}


@router.put('/cameras/{camera_id}/smart-modes')
def put_smart_modes(camera_id:str,payload:m.SmartModes,current:Current):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        camera=camera_access(conn,camera_id,current['id'],'schedules')
        updated=svc.revision(conn,camera_id,{'smart_modes':payload.model_dump(exclude_unset=True)})
        db.audit(conn,camera['home_id'],current['id'],'camera.smart_modes',camera_id)
        return {'camera_id':camera_id,'desired_version':updated['version'],'applied_version':camera['applied_version'],'smart_modes':updated['smart_modes']}


def visible_event_cameras(conn,home_id,user_id):
    ids=[row['id'] for row in conn.execute('SELECT id FROM cameras WHERE home_id=?',(home_id,))]
    return effective_camera_permissions(conn,home_id,user_id,ids)


def scoped_event(conn,event_id,user_id,action='view'):
    row=conn.execute('SELECT * FROM events WHERE id=?',(event_id,)).fetchone()
    if not row: raise HTTPException(404,'Không tìm thấy sự kiện.')
    camera_access(conn,row['camera_id'],user_id,action,historical=True)
    return row


@router.get('/homes/{home_id}/events')
def events(home_id:str,current:Current,limit:int=100,status:str|None=None,kind:str|None=None,
           room_id:str|None=None,camera_id:str|None=None,hours:int|None=None,page:int|None=None,
           page_size:int=10,start:str|None=None,end:str|None=None,severity:str|None=None,active_only:bool=False):
    if not 1<=limit<=500 or not 1<=page_size<=50 or (page is not None and page<1):
        raise HTTPException(422,'Giới hạn/trang không hợp lệ.')
    if active_only and not camera_id:
        raise HTTPException(422,'Chọn camera để xem các cảnh báo đang chặn OTA.')
    if kind and kind not in ('fall','immobility','environment','device'):
        raise HTTPException(422,'Loại sự kiện không hợp lệ.')
    if severity and severity not in ('info','warning','critical'):
        raise HTTPException(422,'Mức cảnh báo không hợp lệ.')
    start_at,end_at=time_range(start,end,hours)
    with db.connect() as conn:
        conn.execute('BEGIN')
        visible=visible_event_cameras(conn,home_id,current['id'])
        if not visible:
            return page_result([],0,page,page_size) if page is not None else []
        placeholders=','.join('?' for _ in visible)
        clauses=['e.home_id=?',f'e.camera_id IN ({placeholders})']
        params=[home_id,*visible]
        if active_only:
            clauses.append("e.status IN ('OPEN','ACKNOWLEDGED')")
        for column,value in [('e.status',status),('e.kind',kind),('c.room_id',room_id),
                             ('e.camera_id',camera_id),('e.severity',severity)]:
            if value:
                clauses.append(column+'=?')
                params.append(value)
        if start_at:
            clauses.append('julianday(e.observed_at)>=julianday(?)')
            params.append(start_at.isoformat())
        if end_at:
            clauses.append('julianday(e.observed_at)<julianday(?)')
            params.append(end_at.isoformat())
        source=(' FROM events e JOIN cameras c ON c.id=e.camera_id AND c.home_id=e.home_id'
                ' LEFT JOIN rooms r ON r.id=c.room_id AND r.home_id=c.home_id'
                ' WHERE '+' AND '.join(clauses))
        total=conn.execute('SELECT count(*)'+source,params).fetchone()[0] if page is not None else 0
        offset=(page-1)*page_size if page is not None else 0
        if page is not None and offset>=total:
            return page_result([],total,page,page_size)
        rows=conn.execute('SELECT e.*, c.name AS camera_name, r.name AS room_name'+source+
                          ' ORDER BY e.received_at DESC,e.id DESC LIMIT ? OFFSET ?',
                          [*params,page_size if page is not None else limit,offset]).fetchall()
        items=[svc.event_public(conn,row,current['id']) for row in rows]
    return page_result(items,total,page,page_size) if page is not None else items


@router.get('/homes/{home_id}/active-events')
def active_events(home_id:str,current:Current,page_size:int=5):
    if not 1<=page_size<=20: raise HTTPException(422,'Giới hạn trang không hợp lệ.')
    with db.connect() as conn:
        visible=visible_event_cameras(conn,home_id,current['id'])
        as_of=db.now()
        if not visible:
            return {'count':0,'unread_count':0,'items':[],'as_of':as_of}
        placeholders=','.join('?' for _ in visible)
        count=conn.execute(f"SELECT count(*) AS n FROM events WHERE home_id=? AND camera_id IN ({placeholders}) AND status IN ('OPEN','ACKNOWLEDGED')", [home_id, *visible]).fetchone()['n']
        unread=conn.execute(f"""SELECT count(*) AS n FROM events e
            WHERE home_id=? AND camera_id IN ({placeholders}) AND status IN ('OPEN','ACKNOWLEDGED')
            AND NOT EXISTS (SELECT 1 FROM event_reads er WHERE er.event_id=e.id AND er.user_id=?)""",
            [home_id,*visible,current['id']]).fetchone()['n']
        sql=f"""
            SELECT e.*, c.name AS camera_name, r.name AS room_name,
                EXISTS (SELECT 1 FROM event_reads er WHERE er.event_id=e.id AND er.user_id=?) AS is_read
            FROM events e
            JOIN cameras c ON c.id=e.camera_id AND c.home_id=e.home_id
            LEFT JOIN rooms r ON r.id=c.room_id AND r.home_id=c.home_id
            WHERE e.home_id=? AND e.camera_id IN ({placeholders}) AND e.status IN ('OPEN','ACKNOWLEDGED')
            ORDER BY is_read ASC, e.received_at DESC, e.id DESC LIMIT ?
        """
        rows=conn.execute(sql, [current['id'],home_id,*visible,page_size]).fetchall()
        items=[svc.event_public(conn,r,current['id']) for r in rows]
        return {'count':count,'unread_count':unread,'items':items,'as_of':as_of}


@router.get('/events/{event_id}')
def get_event(event_id:str,current:Current):
    with db.connect() as conn:
        row=scoped_event(conn,event_id,current['id'])
        return svc.event_public(conn,row,current['id'])


def read_event(conn,event,user_id,can_handle):
    inserted=conn.execute('INSERT INTO event_reads(event_id,user_id) VALUES(?,?) ON CONFLICT DO NOTHING',
                          (event['id'],user_id)).rowcount
    if not can_handle or event['status']!='OPEN':
        return inserted,None
    conn.execute("UPDATE events SET status='ACKNOWLEDGED' WHERE id=?",(event['id'],))
    conn.execute('INSERT INTO actions VALUES(?,?,?,?,?,?)',
                 (db.uid(),event['id'],user_id,'acknowledge','',db.now()))
    db.audit(conn,event['home_id'],user_id,'event.acknowledge',event['id'])
    updated=conn.execute('SELECT * FROM events WHERE id=?',(event['id'],)).fetchone()
    return inserted,svc.event_public(conn,updated)


@router.post('/events/{event_id}/read')
async def mark_event_read(event_id:str,current:Current):
    user_id=current['id']
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        event=scoped_event(conn,event_id,user_id)
        permissions=effective_camera_permissions(conn,event['home_id'],user_id,[event['camera_id']])
        _,updated=read_event(conn,event,user_id,permissions[event['camera_id']]['events'])
    if updated: await svc.broadcast(updated)
    return {'id':event_id,'read':True}


@router.post('/homes/{home_id}/events/read-all')
async def mark_all_events_read(home_id:str,current:Current):
    user_id=current['id']
    count=0
    broadcasts=[]
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        permissions=visible_event_cameras(conn,home_id,user_id)
        if permissions:
            placeholders=','.join('?' for _ in permissions)
            rows=conn.execute(f"""SELECT * FROM events WHERE home_id=? AND camera_id IN ({placeholders})
                AND status IN ('OPEN','ACKNOWLEDGED') ORDER BY received_at,id""",[home_id,*permissions]).fetchall()
            for event in rows:
                inserted,updated=read_event(conn,event,user_id,permissions[event['camera_id']]['events'])
                count+=inserted
                if updated: broadcasts.append(updated)
    for event in broadcasts: await svc.broadcast(event)
    return {'read_count':count,'acknowledged_count':len(broadcasts)}


@router.get('/events/{event_id}/updates')
def event_updates(event_id:str,current:Current,page:int=1,page_size:int=10):
    if page<1 or not 1<=page_size<=100:
        raise HTTPException(422,'Trang hoặc kích thước trang không hợp lệ.')
    with db.connect() as conn:
        conn.execute('BEGIN')
        scoped_event(conn,event_id,current['id'])
        total=conn.execute('SELECT count(*) FROM event_updates WHERE event_id=?',(event_id,)).fetchone()[0]
        offset=(page-1)*page_size
        rows=conn.execute("""SELECT sequence,observed_at,received_at,observation,severity,payload
            FROM event_updates WHERE event_id=? ORDER BY sequence DESC LIMIT ? OFFSET ?""",
            (event_id,page_size,offset)).fetchall() if offset<total else []
    items=[{**dict(row),'payload':json.loads(row['payload'])} for row in rows]
    return page_result(items,total,page,page_size)


@router.get('/events/{event_id}/timeline')
def event_timeline(event_id:str,current:Current,page:int=1,page_size:int=10):
    if page<1 or not 1<=page_size<=100:
        raise HTTPException(422,'Trang hoặc kích thước trang không hợp lệ.')
    source=""" FROM (
      SELECT 'update' AS kind,'update:'||sequence AS id,observed_at AS occurred_at,
        sequence,observation,severity,NULL AS user_name,NULL AS action,NULL AS note
      FROM event_updates WHERE event_id=?
      UNION ALL
      SELECT 'action' AS kind,'action:'||a.id AS id,a.created_at AS occurred_at,
        NULL AS sequence,NULL AS observation,NULL AS severity,u.name AS user_name,a.action,a.note
      FROM actions a JOIN users u ON u.id=a.user_id WHERE a.event_id=?
    ) AS history"""
    with db.connect() as conn:
        conn.execute('BEGIN')
        scoped_event(conn,event_id,current['id'])
        args=(event_id,event_id)
        total=conn.execute('SELECT count(*)'+source,args).fetchone()[0]
        rows=conn.execute('SELECT *'+source+' ORDER BY julianday(occurred_at) DESC,sequence DESC,id DESC LIMIT ? OFFSET ?',
          (*args,page_size,(page-1)*page_size)).fetchall()
    return page_result([dict(row) for row in rows],total,page,page_size)


@router.post('/events/{event_id}/actions')
async def event_action(event_id:str,payload:m.Action,current:Current):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=scoped_event(conn,event_id,current['id'],'events')
        closing=payload.action in ('resolve','safe','false_alarm')
        if closing and row['observation'] in ('abnormal','suspected') and (not payload.confirm_abnormal or not payload.note.strip()):
            raise HTTPException(409,'Còn dấu hiệu bất thường. Cần xác nhận và ghi chú trước khi kết thúc.')
        if row['status'] in ('RESOLVED','FALSE_ALARM') and payload.action!='note': raise HTTPException(409,'Sự kiện đã kết thúc.')
        if payload.action=='acknowledge': conn.execute("UPDATE events SET status='ACKNOWLEDGED' WHERE id=?",(event_id,))
        if closing: conn.execute('UPDATE events SET status=? WHERE id=?',('FALSE_ALARM' if payload.action=='false_alarm' else 'RESOLVED',event_id))
        if payload.action=='silence':
            if row['kind']=='environment' and row['observation']=='abnormal': raise HTTPException(409,'Không tắt cảnh báo môi trường đang bất thường từ thao tác này.')
            conn.execute('INSERT INTO commands(id,camera_id,home_id,user_id,kind,payload,expires,created_at,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)',
                         (db.uid(),row['camera_id'],row['home_id'],current['id'],'silence',db.dumps({'seconds':60,'event_id':event_id}),time.time()+60,db.now(),db.uid()))
        conn.execute('INSERT INTO actions VALUES(?,?,?,?,?,?)',(db.uid(),event_id,current['id'],payload.action,payload.note,db.now()))
        db.audit(conn,row['home_id'],current['id'],'event.'+payload.action,event_id)
        result=svc.event_public(conn,conn.execute('SELECT * FROM events WHERE id=?',(event_id,)).fetchone())
    await svc.broadcast(result)
    return result


def _parse_iso_utc(ts:str):
    from datetime import datetime, timezone
    dt=datetime.fromisoformat(ts.replace('Z','+00:00'))
    return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


@router.get('/cameras/{camera_id}/telemetry')
def telemetry(camera_id:str,current:Current,limit:int=100,start:str|None=None,end:str|None=None,page:int|None=None,page_size:int=10):
    if not 1<=limit<=1000: raise HTTPException(422,'Giới hạn không hợp lệ.')
    with db.connect() as conn:
        camera_access(conn,camera_id,current['id'])
        all_rows=conn.execute('SELECT * FROM telemetry WHERE camera_id=? ORDER BY id DESC',(camera_id,)).fetchall()
        if start and end:
            try:
                a_ep=_parse_iso_utc(start).timestamp()
                b_ep=_parse_iso_utc(end).timestamp()
                all_rows=[r for r in all_rows if a_ep<=_parse_iso_utc(r['observed_at']).timestamp()<=b_ep]
            except Exception:
                raise HTTPException(422,'Định dạng ngày giờ không hợp lệ.')
        if page is not None:
            p=max(1,page);ps=max(1,min(100,page_size));total=len(all_rows)
            sliced=all_rows[(p-1)*ps:p*ps]
            items=[{**dict(r),'payload':json.loads(r['payload'])} for r in sliced]
            return {'items':items,'total':total,'page':p,'page_size':ps,'total_pages':max(1,(total+ps-1)//ps)}
        return [{**dict(r),'payload':json.loads(r['payload'])} for r in all_rows[:limit]]


@router.get('/cameras/{camera_id}/telemetry-summary')
def telemetry_summary(camera_id:str,current:Current,hours:int|None=None,start:str|None=None,end:str|None=None,buckets:int=120):
    import math
    from datetime import datetime, timezone, timedelta
    if not 2<=buckets<=500: raise HTTPException(422,'Số khoảng biểu đồ không hợp lệ.')
    with db.connect() as conn:
        camera=camera_access(conn,camera_id,current['id'])
        now_dt=datetime.now(timezone.utc)
        if start and end:
            try:
                a=_parse_iso_utc(start)
                b=_parse_iso_utc(end)
            except Exception:
                raise HTTPException(422,'Định dạng ngày giờ không hợp lệ.')
        else:
            h=hours if hours and hours>0 else 24
            b=now_dt+timedelta(seconds=5)
            a=now_dt-timedelta(hours=h)
        if a>=b:
            raise HTTPException(422,'Ngày kết thúc phải sau ngày bắt đầu.')

        seconds=max(1,math.ceil((b-a).total_seconds()/buckets))
        n=math.ceil((b-a).total_seconds()/seconds)

        raw_rows=conn.execute('SELECT * FROM telemetry WHERE camera_id=? ORDER BY id ASC',(camera_id,)).fetchall()
        a_ep,b_ep=a.timestamp(),b.timestamp()
        parsed_rows=[]
        for r in raw_rows:
            try:
                obs=_parse_iso_utc(r['observed_at'])
            except Exception:
                continue
            if a_ep<=obs.timestamp()<=b_ep:
                parsed_rows.append((obs,r))
        parsed_rows.sort(key=lambda item:item[0])
        rows=[r for _,r in parsed_rows]

        latest=None
        if parsed_rows:
            latest=dict(parsed_rows[-1][1])
            latest['payload']=json.loads(latest['payload'])

        series={};units={};occupied=set()
        for obs,r in parsed_rows:
            slot=int((obs.timestamp()-a_ep)//seconds)
            if 0<=slot<n:
                occupied.add(slot)
                p=json.loads(r['payload'])
                readings=p.get('readings',{})
                for metric,data in readings.items():
                    if not isinstance(data,dict): continue
                    val=data.get('value')
                    unit=data.get('unit','')
                    quality=data.get('quality','valid')
                    if quality!='valid' or val is None: continue
                    units.setdefault(metric,[])
                    if unit not in units[metric]: units[metric].append(unit)
                    pts=series.setdefault(metric,{}).setdefault(unit,[{'x':(a_ep+i*seconds)*1000,'y':None,'count':0,'min':None,'max':None} for i in range(n)])
                    pt=pts[slot]
                    if pt['y'] is None:
                        pt['y']=float(val);pt['min']=float(val);pt['max']=float(val);pt['count']=1
                    else:
                        pt['y']=(pt['y']*pt['count']+float(val))/(pt['count']+1)
                        pt['min']=min(pt['min'],float(val));pt['max']=max(pt['max'],float(val));pt['count']+=1

        empty=n-len(occupied)
        return {
            'sample_count':len(rows),
            'first_observed_at':rows[0]['observed_at'] if rows else None,
            'last_observed_at':rows[-1]['observed_at'] if rows else None,
            'start':a.isoformat(),
            'end':b.isoformat(),
            'bucket_seconds':seconds,
            'bucket_count':n,
            'empty_buckets':empty,
            'coverage_percent':round(100*(n-empty)/n,1) if n>0 else 0,
            'metric_units':{k:sorted(v) for k,v in units.items()},
            'series':series,
            'latest':latest
        }


@router.get('/homes/{home_id}/notification-settings')
def notification_settings_unavailable(home_id: str, current: Current):
    with db.connect() as conn:
        membership(conn, home_id, current['id'], owner=True)
    raise HTTPException(501, 'Cài đặt thông báo an toàn cần backend PostgreSQL. Backend hiện dùng SQLite.')


@router.get('/homes/{home_id}/settings')
def settings(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        return m.Settings(**json.loads(conn.execute('SELECT settings FROM homes WHERE id=?',(home_id,)).fetchone()[0])).model_dump()


@router.put('/homes/{home_id}/settings')
def save_settings(home_id:str,payload:m.Settings,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        conn.execute('UPDATE homes SET settings=? WHERE id=?',(db.dumps(payload.model_dump()),home_id))
        for camera in conn.execute('SELECT id FROM cameras WHERE home_id=? AND claimed=1',(home_id,)).fetchall(): svc.revision(conn,camera['id'])
        db.audit(conn,home_id,current['id'],'settings.update',home_id)
    return payload.model_dump()


@router.get('/homes/{home_id}/storage')
def storage_usage(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        quota_bytes=int(os.getenv('MAX_HOME_MEDIA_BYTES','536870912'))
        used_bytes=conn.execute('SELECT COALESCE(SUM(size),0) AS total FROM assets WHERE home_id=?',(home_id,)).fetchone()['total']
        reserved_bytes=0
        available_bytes=max(0,quota_bytes-used_bytes)
        used_percent=min(100.0,round((used_bytes/quota_bytes)*100,1)) if quota_bytes else 0
        warning_level='critical' if used_percent>=90 else ('near' if used_percent>=75 else 'stable')
        return {
            'quota_bytes':quota_bytes,
            'used_bytes':used_bytes,
            'reserved_bytes':reserved_bytes,
            'available_bytes':available_bytes,
            'used_percent':used_percent,
            'warning_level':warning_level,
            'retention_days':30,
            'reconciliation':None
        }


@router.get('/homes/{home_id}/assets')
def assets(home_id:str,current:Current,page:int|None=None,page_size:int=10,camera_id:str|None=None,q:str='',status:str|None=None,audio_only:bool=False):
    if len(q)>160: raise HTTPException(422,'Từ khóa quá dài.')
    with db.connect() as conn:
        cameras=svc.visible_cameras(conn,home_id,current['id'])
        visible={c['id']:c['permissions'] for c in cameras}
        if camera_id and camera_id not in visible:
            raise HTTPException(404,'Không tìm thấy camera hoặc không có quyền.')

        clauses=['home_id=?']
        params=[home_id]
        if camera_id:
            clauses.append('camera_id=?')
            params.append(camera_id)
        if audio_only:
            clauses.append("mime LIKE 'audio/%'")
        if q:
            clauses.append('name LIKE ?')
            params.append(f'%{q}%')
        if status:
            clauses.append('status=?')
            params.append(status)

        query=f"SELECT * FROM assets WHERE {' AND '.join(clauses)} ORDER BY created_at DESC"
        all_rows=conn.execute(query,params).fetchall()

        filtered=[
            r for r in all_rows
            if r['camera_id'] in visible and (
                not r['mime'].startswith('audio/')
                or visible[r['camera_id']]['audio']
                or visible[r['camera_id']]['schedules']
            )
        ]

        used={}
        reminders=conn.execute('SELECT asset_id, id, name, enabled FROM reminders WHERE home_id=? AND asset_id IS NOT NULL',(home_id,)).fetchall()
        for rem in reminders:
            used.setdefault(rem['asset_id'],[]).append({'id':rem['id'],'name':rem['name'],'enabled':bool(rem['enabled'])})

        items=[]
        for r in filtered:
            item={k:r[k] for k in ('id','camera_id','event_id','name','mime','size','status','error','created_at')}
            item['used_by']=used.get(r['id'],[])
            item['used_count']=len(item['used_by'])
            items.append(item)

        if page is not None:
            p=max(1,page)
            ps=max(1,min(100,page_size))
            total=len(items)
            paged_items=items[(p-1)*ps:p*ps]
            return {'items':paged_items,'total':total,'page':p,'page_size':ps,'total_pages':max(1,(total+ps-1)//ps)}
        return items


async def write_asset(request,home_id,camera_id,event_id=None):
    mime=request.headers.get('content-type','').split(';')[0]
    extensions={'image/jpeg':'.jpg','image/png':'.png','video/mp4':'.mp4','video/webm':'.webm','audio/webm':'.webm','audio/mpeg':'.mp3','audio/wav':'.wav','audio/ogg':'.ogg','audio/mp4':'.m4a'}
    if mime not in extensions: raise HTTPException(415,'Định dạng file chưa được hỗ trợ.')
    asset_id=db.uid();filename=asset_id+extensions[mime];path=db.MEDIA_ROOT/filename
    size=0;prefix=b''
    quota=int(os.getenv('MAX_HOME_MEDIA_BYTES',str(512*1024*1024)))
    event_image=bool(event_id and mime.startswith('image/'))
    if not event_image:
        with db.connect() as conn:
            used=conn.execute("SELECT COALESCE(SUM(size),0) FROM assets WHERE home_id=? AND status='ready'",(home_id,)).fetchone()[0]
    try:
        with path.open('wb') as output:
            async for chunk in request.stream():
                size+=len(chunk)
                if size>25*1024*1024: raise HTTPException(413,'File vượt quá 25 MB.')
                if not event_image and used+size>quota: raise HTTPException(413,'Nhà đã đạt giới hạn lưu trữ media.')
                if len(prefix)<16: prefix=(prefix+chunk)[:16]
                output.write(chunk)
        signatures={'image/jpeg':prefix.startswith(b'\xff\xd8\xff'),'image/png':prefix.startswith(b'\x89PNG\r\n\x1a\n'),
                    'audio/wav':prefix.startswith(b'RIFF') and prefix[8:12]==b'WAVE','audio/ogg':prefix.startswith(b'OggS'),
                    'audio/mpeg':prefix.startswith(b'ID3') or prefix[:2] in (b'\xff\xfb',b'\xff\xf3',b'\xff\xf2'),
                    'audio/webm':prefix.startswith(b'\x1aE\xdf\xa3'),'video/webm':prefix.startswith(b'\x1aE\xdf\xa3'),'video/mp4':prefix[4:8]==b'ftyp','audio/mp4':prefix[4:8]==b'ftyp'}
        if not signatures.get(mime): raise HTTPException(415,'Nội dung file không khớp định dạng khai báo.')
        from urllib.parse import unquote
        name=unquote(request.headers.get('x-file-name','Tài nguyên'))[:160]
        with db.connect() as conn:
            conn.execute('BEGIN IMMEDIATE')
            if event_image:
                content=path.read_bytes()
                for existing in conn.execute("SELECT * FROM assets WHERE camera_id=? AND event_id=? AND mime=? AND size=? AND status='ready'",
                                             (camera_id,event_id,mime,size)):
                    previous=svc.asset_path(existing)
                    if previous.is_file() and previous.read_bytes()==content:
                        path.unlink()
                        return {'id':existing['id'],'name':existing['name'],'mime':mime,'size':size,'status':'ready'}
            current_used=conn.execute("SELECT COALESCE(SUM(size),0) FROM assets WHERE home_id=? AND status='ready'",(home_id,)).fetchone()[0]
            if current_used+size>quota: raise HTTPException(413,'Nhà đã đạt giới hạn lưu trữ media.')
            conn.execute('INSERT INTO assets(id,home_id,camera_id,event_id,name,mime,size,path,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
                         (asset_id,home_id,camera_id,event_id,name,mime,size,filename,db.now()))
            if event_id is None and mime.startswith('image/'):
                old_snapshots=conn.execute("SELECT id,path FROM assets WHERE camera_id=? AND event_id IS NULL AND mime LIKE 'image/%' ORDER BY created_at DESC LIMIT -1 OFFSET 3",(camera_id,)).fetchall()
                for snapshot in old_snapshots:
                    (db.MEDIA_ROOT/snapshot['path']).unlink(missing_ok=True)
                    conn.execute("DELETE FROM assets WHERE id=?",(snapshot['id'],))
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {'id':asset_id,'name':name,'mime':mime,'size':size,'status':'ready'}


@router.post('/cameras/{camera_id}/assets',status_code=201)
async def upload_audio(camera_id:str,request:Request,current:Current):
    with db.connect() as conn: camera=camera_access(conn,camera_id,current['id'],'audio')
    if not request.headers.get('content-type','').startswith('audio/'): raise HTTPException(415,'Chỉ tải âm thanh ở màn hình này.')
    return await write_asset(request,camera['home_id'],camera_id)


@router.get('/assets/{asset_id}')
def asset_file(asset_id:str,current:Current):
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM assets WHERE id=?',(asset_id,)).fetchone()
        if not row: raise HTTPException(404,'Không tìm thấy tài nguyên.')
        asset_camera_access(conn,row,current['id'])
        return FileResponse(svc.asset_path(row),media_type=row['mime'],headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})


@router.delete('/assets/{asset_id}')
def delete_asset(asset_id:str,current:Current):
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM assets WHERE id=?',(asset_id,)).fetchone()
        if not row: raise HTTPException(404,'Không tìm thấy tài nguyên.')
        camera_access(conn,row['camera_id'],current['id'],'manage')
        if row['event_id']: raise HTTPException(409,'Bằng chứng được quản lý theo chính sách lưu trữ.')
        if conn.execute('SELECT 1 FROM reminders WHERE asset_id=?',(asset_id,)).fetchone(): raise HTTPException(409,'Âm thanh đang được lịch nhắc sử dụng.')
        (db.MEDIA_ROOT/row['path']).unlink(missing_ok=True)
        conn.execute("UPDATE assets SET status='expired' WHERE id=?",(asset_id,))
        db.audit(conn,row['home_id'],current['id'],'asset.delete',asset_id)
    return {'message':'Đã xóa file âm thanh.'}


@router.get('/homes/{home_id}/reminders')
def reminders(home_id:str,current:Current):
    with db.connect() as conn:
        allowed={c['id'] for c in svc.visible_cameras(conn,home_id,current['id'])}
        return [{**svc.reminder_public(r),'asset_status':r['asset_status'],'asset_error':r['asset_error']} for r in conn.execute('SELECT r.*,a.status AS asset_status,a.error AS asset_error FROM reminders r LEFT JOIN assets a ON a.id=r.asset_id WHERE r.home_id=? ORDER BY r.time',(home_id,)) if r['camera_id'] in allowed]


def save_reminder(home_id,payload,current,reminder_id=None):
    values=payload.model_dump(mode='json');reminder_id=reminder_id or db.uid()
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        camera=camera_access(conn,payload.camera_id,current['id'],'schedules')
        if camera['home_id']!=home_id: raise HTTPException(422,'Camera không thuộc nhà.')
        old=conn.execute('SELECT * FROM reminders WHERE id=?',(reminder_id,)).fetchone()
        if old: camera_access(conn,old['camera_id'],current['id'],'schedules')
        asset_id=payload.asset_id
        if payload.source=='audio':
            asset=conn.execute("SELECT * FROM assets WHERE id=? AND camera_id=? AND status='ready' AND mime LIKE 'audio/%'",(asset_id,payload.camera_id)).fetchone()
            if not asset: raise HTTPException(422,'File âm thanh không sẵn sàng hoặc thuộc camera khác.')
        else:
            if old and old['source']=='tts' and old['text']==payload.text and old['camera_id']==payload.camera_id:
                asset_id=old['asset_id']
            else:
                asset_id=db.uid()
                conn.execute("INSERT INTO assets(id,home_id,camera_id,name,mime,size,path,status,created_at) VALUES(?,?,?,?,?,0,?,'pending',?)",(asset_id,home_id,payload.camera_id,payload.name+'.wav','audio/wav',asset_id+'.wav',db.now()))
        version=old['version']+1 if old else 1
        conn.execute('''INSERT INTO reminders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET camera_id=excluded.camera_id,name=excluded.name,time=excluded.time,weekdays=excluded.weekdays,once_date=excluded.once_date,timezone=excluded.timezone,enabled=excluded.enabled,source=excluded.source,text=excluded.text,asset_id=excluded.asset_id,volume=excluded.volume,version=excluded.version,late_seconds=excluded.late_seconds''',
        (reminder_id,home_id,payload.camera_id,payload.name,payload.time,db.dumps(payload.weekdays),values['once_date'],payload.timezone,int(payload.enabled),payload.source,payload.text,asset_id,payload.volume,version,payload.late_seconds,old['created_at'] if old else db.now()))
        svc.revision(conn,payload.camera_id)
        if old and old['camera_id']!=payload.camera_id: svc.revision(conn,old['camera_id'])
        db.audit(conn,home_id,current['id'],'reminder.save',reminder_id)
    return {'id':reminder_id,'status':'pending','asset_id':asset_id}


@router.post('/homes/{home_id}/reminders',status_code=201)
def create_reminder(home_id:str,payload:m.Reminder,current:Current):
    return save_reminder(home_id,payload,current)


@router.put('/reminders/{reminder_id}')
def update_reminder(reminder_id:str,payload:m.Reminder,current:Current):
    with db.connect() as conn:
        old=conn.execute('SELECT * FROM reminders WHERE id=?',(reminder_id,)).fetchone()
        if not old: raise HTTPException(404,'Không tìm thấy lịch nhắc.')
        camera_access(conn,old['camera_id'],current['id'],'schedules')
    return save_reminder(old['home_id'],payload,current,reminder_id)


@router.delete('/reminders/{reminder_id}')
def remove_reminder(reminder_id:str,current:Current):
    with db.connect() as conn:
        old=conn.execute('SELECT * FROM reminders WHERE id=?',(reminder_id,)).fetchone()
        if not old: raise HTTPException(404,'Không tìm thấy lịch nhắc.')
        camera_access(conn,old['camera_id'],current['id'],'schedules')
        conn.execute('DELETE FROM reminders WHERE id=?',(reminder_id,))
        svc.revision(conn,old['camera_id'])
        db.audit(conn,old['home_id'],current['id'],'reminder.delete',reminder_id)
    return {'message':'Đã xóa lịch. Đang chờ thiết bị nhận cấu hình mới.'}


@router.get('/homes/{home_id}/executions')
def executions(home_id:str,current:Current):
    with db.connect() as conn:
        allowed={c['id'] for c in svc.visible_cameras(conn,home_id,current['id'])}
        return [dict(r) for r in conn.execute('SELECT e.* FROM executions e JOIN cameras c ON c.id=e.camera_id WHERE c.home_id=? ORDER BY e.created_at DESC LIMIT 200',(home_id,)) if r['camera_id'] in allowed]


@router.post('/cameras/{camera_id}/commands',status_code=201)
def command(camera_id:str,payload:m.Command,current:Current):
    with db.connect() as conn:
        camera=camera_access(conn,camera_id,current['id'],'audio')
        if payload.kind=='silence': raise HTTPException(422,'Hãy tắt âm từ đúng sự kiện để kiểm tra chính sách cảnh báo.')
        if payload.asset_id:
            asset=conn.execute("SELECT * FROM assets WHERE id=? AND camera_id=? AND mime LIKE 'audio/%' AND status='ready'",(payload.asset_id,camera_id)).fetchone()
            if not asset: raise HTTPException(422,'Âm thanh không thuộc camera hoặc chưa sẵn sàng.')
        old=conn.execute('SELECT * FROM commands WHERE user_id=? AND idempotency_key=?',(current['id'],payload.idempotency_key)).fetchone()
        command_payload={'asset_id':payload.asset_id,'volume':payload.volume}
        if payload.kind in ('ptz_move','ptz_center'):
            command_payload['direction']=payload.direction
            command_payload['degrees']=payload.degrees
        if payload.kind in ('bt_scan','bt_connect','bt_disconnect'):
            command_payload['bt_address']=payload.bt_address
            command_payload['bt_name']=payload.bt_name
        if old:
            if old['camera_id']!=camera_id or old['kind']!=payload.kind or json.loads(old['payload'])!=command_payload: raise HTTPException(409,'Mã lệnh đã được dùng cho nội dung khác.')
            return {'id':old['id'],'status':old['status']}
        command_id=db.uid()
        conn.execute('INSERT INTO commands(id,camera_id,home_id,user_id,kind,payload,expires,created_at,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)',
                     (command_id,camera_id,camera['home_id'],current['id'],payload.kind,db.dumps(command_payload),time.time()+payload.ttl_seconds,db.now(),payload.idempotency_key))
        db.audit(conn,camera['home_id'],current['id'],'command.create',command_id)
    return {'id':command_id,'status':'pending'}


@router.get('/cameras/{camera_id}/commands')
def commands(camera_id:str,current:Current):
    with db.connect() as conn:
        camera_access(conn,camera_id,current['id'],'audio')
        return [{**dict(r),'payload':json.loads(r['payload'])} for r in conn.execute('SELECT * FROM commands WHERE camera_id=? ORDER BY created_at DESC LIMIT 50',(camera_id,))]


def _save_camera_bluetooth(conn,camera_id:str,payload:dict):
    conn.execute("CREATE TABLE IF NOT EXISTS camera_bluetooth(camera_id TEXT PRIMARY KEY,payload TEXT NOT NULL DEFAULT '{}',updated_at TEXT NOT NULL)")
    clean={
        'connected':bool(payload.get('connected')),
        'deviceName':str(payload.get('deviceName') or '')[:120],
        'address':str(payload.get('address') or '')[:32],
        'status':'connected' if payload.get('connected') else 'disconnected',
        'devices':payload.get('devices') if isinstance(payload.get('devices'),list) else [],
    }
    conn.execute('''INSERT INTO camera_bluetooth(camera_id,payload,updated_at) VALUES(?,?,?)
        ON CONFLICT(camera_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at''',
        (camera_id,db.dumps(clean),db.now()))


@router.get('/cameras/{camera_id}/bluetooth')
def get_camera_bluetooth(camera_id:str,current:Current):
    with db.connect() as conn:
        camera_access(conn,camera_id,current['id'])
        conn.execute("CREATE TABLE IF NOT EXISTS camera_bluetooth(camera_id TEXT PRIMARY KEY,payload TEXT NOT NULL DEFAULT '{}',updated_at TEXT NOT NULL)")
        row=conn.execute('SELECT payload,updated_at FROM camera_bluetooth WHERE camera_id=?',(camera_id,)).fetchone()
        data=json.loads(row['payload']) if row else {'connected':False,'deviceName':'','address':'','status':'disconnected','devices':[]}
        data['updated_at']=row['updated_at'] if row else None
        now_ts=time.time()
        active_scan=conn.execute("SELECT id,status FROM commands WHERE camera_id=? AND kind='bt_scan' AND status IN ('pending','accepted','executing') AND expires>?",(camera_id,now_ts)).fetchone()
        active_conn=conn.execute("SELECT id,status,payload FROM commands WHERE camera_id=? AND kind='bt_connect' AND status IN ('pending','accepted','executing') AND expires>? ORDER BY created_at DESC LIMIT 1",(camera_id,now_ts)).fetchone()
        last_cmd=conn.execute("SELECT id,kind,status,result,created_at FROM commands WHERE camera_id=? AND kind IN ('bt_scan','bt_connect','bt_disconnect') ORDER BY created_at DESC LIMIT 1",(camera_id,)).fetchone()
        data['scanning']=bool(active_scan)
        data['connecting_address']=json.loads(active_conn['payload']).get('bt_address') if active_conn else None
        data['last_command']=dict(last_cmd) if last_cmd else None
        return data


@router.get('/homes/{home_id}/audit')
def audit(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        return [dict(r) for r in conn.execute('SELECT a.*,u.name AS user_name FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE home_id=? ORDER BY created_at DESC LIMIT 200',(home_id,))]


@router.get('/homes/{home_id}/delivery-status')
def deliveries(home_id:str,current:Current):
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        return [dict(r) for r in conn.execute('SELECT id,event_id,status,attempts,sent_count,error FROM deliveries WHERE home_id=?',(home_id,))]


# Device APIs authenticate a separate device credential, never a browser session.
@router.post('/device/heartbeat')
def heartbeat(payload:m.Heartbeat,current:Device):
    with db.connect() as conn:
        conn.execute('UPDATE cameras SET last_seen=?,observation=?,capabilities=? WHERE id=?',(db.now(),payload.observation,db.dumps(svc.heartbeat_capabilities(payload)),current['id']))
        if isinstance(payload.bluetooth,dict):
            _save_camera_bluetooth(conn,current['id'],payload.bluetooth)
    return {'server_time':db.now(),'desired_version':current['desired_version']}


@router.post('/device/bluetooth')
def device_bluetooth(payload:dict,current:Device):
    with db.connect() as conn:
        _save_camera_bluetooth(conn,current['id'],payload)
    return {'stored':True}


@router.get('/device/config')
def device_config(current:Device):
    with db.connect() as conn:
        row=conn.execute('SELECT payload FROM configurations WHERE camera_id=? ORDER BY version DESC LIMIT 1',(current['id'],)).fetchone()
    return svc.device_config_payload(json.loads(row[0]) if row else {'version':0,'reminders':[]})


@router.post('/device/config/ack')
def config_ack(payload:m.ConfigAck,current:Device):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        camera=conn.execute('SELECT * FROM cameras WHERE id=?',(current['id'],)).fetchone()
        if not conn.execute('SELECT 1 FROM configurations WHERE camera_id=? AND version=?',(current['id'],payload.version)).fetchone(): raise HTTPException(422,'Không có phiên bản cấu hình này.')
        if payload.version<camera['applied_version']: raise HTTPException(409,'Phản hồi cấu hình cũ.')
        if payload.success: conn.execute('UPDATE cameras SET applied_version=?,config_error=? WHERE id=?',(payload.version,payload.error or None,current['id']))
        else: conn.execute('UPDATE cameras SET config_error=? WHERE id=?',(payload.error or 'Thiết bị từ chối cấu hình',current['id']))
    return {'message':'Đã ghi nhận phản hồi.'}


@router.post('/device/events')
async def device_event(payload:m.EventInput,current:Device):
    event,changed=svc.ingest_event(current,payload)
    if changed: await svc.broadcast(event)
    return {'id':event['id'],'event_id':payload.event_id,'sequence':event['sequence'],'stored':True}


@router.post('/device/telemetry')
async def device_telemetry(payload:m.Telemetry,current:Device):
    with db.connect() as conn:
        inserted=conn.execute('INSERT OR IGNORE INTO telemetry(camera_id,message_id,payload,observed_at,received_at) VALUES(?,?,?,?,?)',
                     (current['id'],payload.message_id,db.dumps(payload.model_dump()),payload.observed_at,db.now())).rowcount
    for event in (svc.evaluate_environment(current,payload) if inserted else []):
        await svc.broadcast(event)
    with db.connect() as conn:
        rows=conn.execute("SELECT id FROM events WHERE camera_id=? AND kind='environment' AND source_id IN (?,?,?,?) ORDER BY id",
            (current['id'],*svc.telemetry_event_sources(payload.message_id).values())).fetchall()
    return {'stored':True,'message_id':payload.message_id,'events':[{'id':row['id']} for row in rows]}


@router.get('/device/commands')
def device_commands(current:Device):
    with db.connect() as conn:
        conn.execute("UPDATE commands SET status='expired' WHERE camera_id=? AND expires<? AND status IN ('pending','accepted')",(current['id'],time.time()))
        return [{**dict(r),'payload':json.loads(r['payload'])} for r in conn.execute("SELECT * FROM commands WHERE camera_id=? AND status IN ('pending','accepted') AND expires>? ORDER BY created_at",(current['id'],time.time()))]


@router.post('/device/commands/{command_id}/ack')
def command_ack(command_id:str,payload:m.CommandAck,current:Device):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute('SELECT * FROM commands WHERE id=? AND camera_id=?',(command_id,current['id'])).fetchone()
        if not row: raise HTTPException(404,'Không tìm thấy lệnh cho thiết bị.')
        if row['status'] in ('executed','failed','expired'):
            if row['status']==payload.status: return {'status':row['status']}
            raise HTTPException(409,{'message':'Lệnh đã kết thúc.','status':row['status']})
        if row['expires']<time.time() and row['status']!='executing': raise HTTPException(409,'Lệnh đã hết hạn.')
        stages={'pending':0,'accepted':1,'executing':2,'executed':3,'failed':3}
        if stages.get(row['status'],0)>stages[payload.status]: raise HTTPException(409,'Không được lùi trạng thái lệnh.')
        conn.execute('UPDATE commands SET status=?,result=? WHERE id=?',(payload.status,payload.detail,command_id))
    return {'status':payload.status}


@router.post('/device/executions')
def execution(payload:m.Execution,current:Device):
    with db.connect() as conn:
        reminder=conn.execute('SELECT * FROM reminders WHERE id=? AND camera_id=?',(payload.reminder_id,current['id'])).fetchone()
        if not reminder: raise HTTPException(404,'Lịch không thuộc thiết bị.')
        conn.execute('INSERT OR IGNORE INTO executions VALUES(?,?,?,?,?,?,?)',(db.uid(),current['id'],payload.reminder_id,payload.occurrence,payload.status,payload.detail,db.now()))
    return {'stored':True}


@router.get('/device/assets/{asset_id}')
def device_asset(asset_id:str,current:Device):
    with db.connect() as conn:
        row=conn.execute('SELECT * FROM assets WHERE id=? AND camera_id=?',(asset_id,current['id'])).fetchone()
        if not row: raise HTTPException(404,'Không tìm thấy file cho thiết bị.')
        return FileResponse(svc.asset_path(row),media_type=row['mime'],headers={'Cache-Control':'no-store'})


@router.post('/device/evidence',status_code=201)
async def evidence(request:Request,current:Device,event_id:str|None=None):
    if event_id:
        with db.connect() as conn:
            if not conn.execute('SELECT 1 FROM events WHERE id=? AND camera_id=?',(event_id,current['id'])).fetchone(): raise HTTPException(404,'Sự kiện không thuộc thiết bị.')
    elif not request.headers.get('content-type','').startswith('image/'):
        raise HTTPException(422,'Cần sự kiện đích cho clip bằng chứng.')
    return await write_asset(request,current['home_id'],current['id'],event_id)


@router.get('/cameras/{camera_id}/snapshot')
def snapshot(camera_id:str,current:Current):
    with db.connect() as conn:
        camera_access(conn,camera_id,current['id'])
        row=conn.execute("SELECT * FROM assets WHERE camera_id=? AND mime LIKE 'image/%' AND status='ready' ORDER BY created_at DESC LIMIT 1",(camera_id,)).fetchone()
        if not row: raise HTTPException(404,'Thiết bị chưa gửi hình ảnh.')
        return FileResponse(svc.asset_path(row),media_type=row['mime'],headers={'Cache-Control':'no-store','X-Captured-At':row['created_at']})


@router.post('/cameras/{camera_id}/tts-preview')
def tts_preview(camera_id:str,payload:m.TtsPreview,current:Current):
    from .tts import preview_audio
    with db.connect() as conn: camera_access(conn,camera_id,current['id'],'schedules')
    throttle('tts-preview:'+current['id'],6,60)
    return Response(content=preview_audio(payload.text),media_type='audio/wav',headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

@router.post('/homes/{home_id}/invitation-codes',status_code=201)
def create_invitation_code(home_id:str,current:Current):
    from . import invitation_codes as codes
    throttle('invitation-code-create:'+current['id'],20,3600)
    code=codes.generate();code_id=db.uid();expires=time.time()+7*86400
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE');membership(conn,home_id,current['id'],owner=True)
        conn.execute('INSERT INTO invitation_codes(id,home_id,code_hash,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?)',
            (code_id,home_id,codes.code_hash(code),current['id'],db.now(),expires))
        db.audit(conn,home_id,current['id'],'invitation_code.create',code_id)
    return {'id':code_id,'code':code,'role':'member','expires_at':datetime.fromtimestamp(expires,timezone.utc).isoformat()}

@router.get('/homes/{home_id}/invitation-codes')
def list_invitation_codes(home_id:str,current:Current):
    from . import invitation_codes as codes
    with db.connect() as conn:
        membership(conn,home_id,current['id'],owner=True)
        rows=conn.execute('SELECT id,created_at,expires_at,used_at,revoked_at FROM invitation_codes WHERE home_id=? ORDER BY created_at DESC LIMIT 50',(home_id,)).fetchall()
    return [{**dict(row),'expires_at':datetime.fromtimestamp(row['expires_at'],timezone.utc).isoformat(),
        'status':codes.status(row,time.time()),'role':'member'} for row in rows]

@router.delete('/homes/{home_id}/invitation-codes/{code_id}')
def revoke_invitation_code(home_id:str,code_id:str,current:Current):
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE');membership(conn,home_id,current['id'],owner=True)
        result=conn.execute('UPDATE invitation_codes SET revoked_at=? WHERE id=? AND home_id=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?',
            (db.now(),code_id,home_id,time.time()))
        if not result.rowcount: raise HTTPException(409,'Mã mời không còn hiệu lực hoặc đã được sử dụng.')
        db.audit(conn,home_id,current['id'],'invitation_code.revoke',code_id)
    return {'message':'Đã thu hồi mã mời.'}

@router.post('/invitation-codes/join')
def join_invitation_code(payload:m.JoinInvitationCode,request:Request,current:Current):
    from . import invitation_codes as codes
    if not current['verified']: raise HTTPException(403,'Vui lòng xác minh email trước khi tham gia nhà.')
    throttle('invitation-code-user:'+current['id'],5,900)
    throttle('invitation-code-ip:'+client_key(request),20,900)
    with db.connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute('SELECT * FROM invitation_codes WHERE code_hash=?',(codes.code_hash(payload.code),)).fetchone()
        codes.invalid(row,time.time());home=row['home_id']
        target=conn.execute('SELECT name FROM homes WHERE id=?',(home,)).fetchone()
        if not target: raise HTTPException(400,'Nhà của mã mời này không còn khả dụng.')
        if conn.execute('SELECT 1 FROM memberships WHERE home_id=? AND user_id=?',(home,current['id'])).fetchone():
            raise HTTPException(409,'Bạn đã là thành viên của nhà này.')
        cameras=[item['id'] for item in conn.execute('SELECT id FROM cameras WHERE home_id=? AND claimed=1',(home,))]
        conn.execute('INSERT INTO memberships(home_id,user_id,role,scopes,rights) VALUES(?,?,?,?,?)',(home,current['id'],'member',db.dumps(cameras),'{}'))
        store_camera_grants(conn,home,current['id'],m.Access(role='member',scopes=cameras))
        conn.execute('UPDATE invitation_codes SET used_by=?,used_at=? WHERE id=?',(current['id'],db.now(),row['id']))
        db.audit(conn,home,current['id'],'invitation_code.accept',row['id'])
    return {'home_id':home,'home_name':target['name'],'role':'member','message':'Đã tham gia nhà thành công.'}
