"""Server-side identity lookup; never trust tenant or camera IDs from device bodies."""
from .native_sessions import session_token
import hashlib
import hmac
import os
import secrets
from datetime import timedelta
from fastapi import HTTPException, Request
from . import pgdb as db
from .security import password_hash,password_matches,check_origin,COOKIE,SESSION_SECONDS

def digest(value): return hashlib.sha256(value.encode()).digest()
def verification_code_digest(value):
    key=os.environ['SESSION_CSRF_KEY'].encode()
    return hmac.new(key,b'annha:email-verification-code:'+value.encode(),hashlib.sha256).digest()

def reset_code_digest(email,value):
    return hmac.new(os.environ['SESSION_CSRF_KEY'].encode(),
        b'annha:password-reset-code:'+email.encode()+b':'+value.encode(),hashlib.sha256).digest()

def csrf_for(token): return hmac.new(os.environ['SESSION_CSRF_KEY'].encode(),token.encode(),hashlib.sha256).hexdigest()
def public_user(row): return {**{key:row[key] for key in ('id','name','email')},'verified':bool(row.get('email_verified_at'))}

def session_user(token):
    if not token: raise HTTPException(401,'Vui lòng đăng nhập.')
    with db.connect('auth') as conn:
        row=conn.execute('''SELECT u.id,u.name,u.email,u.email_verified_at,u.email_version,u.auth_version,s.token_hash,s.csrf_hash,s.expires_at AS session_expires_at FROM annha_private.sessions s JOIN annha_private.users u ON u.id=s.user_id
          WHERE s.token_hash=%s AND s.expires_at>now() AND s.revoked_at IS NULL AND s.auth_version=u.auth_version
          AND u.disabled_at IS NULL AND u.deleted_at IS NULL''',(digest(token),)).fetchone()
    if not row: raise HTTPException(401,'Phiên đăng nhập đã hết hạn.')
    row=dict(row);row['id']=str(row['id']);row['verified']=bool(row['email_verified_at']);row['csrf']=csrf_for(token)
    if not hmac.compare_digest(digest(row['csrf']),bytes(row['csrf_hash'])): raise HTTPException(401,'Phiên không còn hợp lệ.')
    return row

def user(request:Request):
    result=session_user(session_token(request))
    if request.method not in ('GET','HEAD','OPTIONS') and not hmac.compare_digest(request.headers.get('x-csrf-token',''),result['csrf']):
        raise HTTPException(403,'Mã bảo vệ phiên không hợp lệ. Hãy tải lại trang.')
    return result

def membership(home,user_id,owner=False):
    with db.connect('auth') as conn:
        row=conn.execute("""SELECT m.*,COALESCE(g.scopes,'[]'::jsonb) AS scopes,
          jsonb_build_object('audio',COALESCE(g.audio,false),'schedules',COALESCE(g.schedules,false)) AS rights
          FROM annha_private.home_memberships m LEFT JOIN LATERAL (
            SELECT jsonb_agg(camera_id::text) FILTER(WHERE can_view) AS scopes,bool_or(can_play_audio) AS audio,bool_or(can_edit_reminders) AS schedules
            FROM annha_private.camera_grants WHERE home_id=m.home_id AND user_id=m.user_id
          ) g ON true WHERE m.home_id=%s AND m.user_id=%s AND m.revoked_at IS NULL AND EXISTS(SELECT 1 FROM annha.homes h WHERE h.id=m.home_id AND h.archived_at IS NULL)""",(home,user_id)).fetchone()
        if not row: raise HTTPException(404,'Không tìm thấy nhà hoặc chưa được cấp quyền.')
    if owner and row['role']!='owner': raise HTTPException(403,'Thao tác này cần quyền chủ nhà.')
    return dict(row)

def effective_camera_permissions(home,user_id,camera_ids=None):
    with db.connect('auth') as conn:
        member=conn.execute('SELECT role FROM annha_private.home_memberships WHERE home_id=%s AND user_id=%s AND revoked_at IS NULL',(home,user_id)).fetchone()
        if not member: raise HTTPException(404,'Không tìm thấy nhà hoặc chưa được cấp quyền.')
        if member['role']=='owner':
            return {str(camera):{'view':True,'events':True,'audio':True,'schedules':True,'manage':True} for camera in (camera_ids or [])}
        if camera_ids is None:
            rows=conn.execute('''SELECT camera_id,can_view,can_handle_events,can_play_audio,can_edit_reminders
                FROM annha_private.camera_grants WHERE home_id=%s AND user_id=%s''',(home,user_id)).fetchall()
        else:
            rows=conn.execute('''SELECT camera_id,can_view,can_handle_events,can_play_audio,can_edit_reminders
                FROM annha_private.camera_grants WHERE home_id=%s AND user_id=%s AND camera_id=ANY(%s::uuid[])''',(home,user_id,camera_ids)).fetchall()
    result={}
    for row in rows:
        if not row['can_view']: continue
        caregiver=member['role']=='caregiver'
        result[str(row['camera_id'])]={'view':True,'events':caregiver and bool(row['can_handle_events']),
            'audio':caregiver and bool(row['can_play_audio']),'schedules':caregiver and bool(row['can_edit_reminders']),'manage':False}
    return result

def camera_access(camera_id,user_id,action='view',historical=False):
    if action not in ('view','events','audio','schedules','manage'):
        raise HTTPException(404,'Không tìm thấy chức năng.')
    with db.connect('auth') as conn:
        row=conn.execute('SELECT * FROM annha.cameras WHERE id=%s',(camera_id,)).fetchone()
    if not row or (row['retired_at'] and not historical): raise HTTPException(404,'Không tìm thấy camera.')
    home=str(row['home_id'])
    with db.connect('app',home,user_id) as conn:
        allowed=conn.execute('SELECT annha_private.can_camera(%s,%s,%s) AS allowed',(home,camera_id,action)).fetchone()['allowed']
    if not allowed: raise HTTPException(404 if action=='view' else 403,'Camera ngoài phạm vi quyền truy cập.')
    return {**dict(row),'id':str(row['id']),'home_id':home}

def device_identity(token):
    if not token: raise HTTPException(401,'Thông tin xác thực thiết bị không hợp lệ.')
    with db.connect('auth') as conn:
        row=conn.execute('''SELECT c.*,t.expires_at AS credential_expires_at FROM annha_private.device_credentials t JOIN annha.cameras c ON c.id=t.camera_id AND c.device_id=t.device_id
          WHERE t.token_hash=%s AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at>now()) AND c.retired_at IS NULL AND EXISTS(SELECT 1 FROM annha.homes h WHERE h.id=c.home_id AND h.archived_at IS NULL)''',(digest(token),)).fetchone()
    if not row: raise HTTPException(401,'Thông tin xác thực thiết bị không hợp lệ.')
    return {**dict(row),'id':str(row['id']),'home_id':str(row['home_id'])}

def device(request:Request):
    header=request.headers.get('authorization','')
    return device_identity(header[7:] if header.startswith('Bearer ') else '')

def throttle(key,maximum=10,seconds=900):
    with db.connect('auth') as conn:
        row=conn.execute('''INSERT INTO annha_private.rate_limits(key_hash,hits,window_end) VALUES(%s,1,now()+%s)
           ON CONFLICT(key_hash) DO UPDATE SET hits=CASE WHEN annha_private.rate_limits.window_end<now() THEN 1 ELSE annha_private.rate_limits.hits+1 END,
            window_end=CASE WHEN annha_private.rate_limits.window_end<now() THEN excluded.window_end ELSE annha_private.rate_limits.window_end END RETURNING hits''',(digest(key),timedelta(seconds=seconds))).fetchone()
    if row['hits']>maximum: raise HTTPException(429,'Quá nhiều lần thử. Vui lòng thử lại sau.')
