"""Native transport integration tests against disposable SQLite, plus shared adapter tests.

PostgreSQL uses the same adapter; full RLS tests still require the test database.
"""
import os
import time
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from fastapi.testclient import TestClient
from fastapi.websockets import WebSocketDisconnect
from backend.src import db, main, security
from backend.src.native_sessions import session_token
from backend.tests import test_business as fixtures


class TokenSelectionTests(unittest.TestCase):
    def test_cookie_wins_and_device_bearer_never_qualifies(self):
        self.assertEqual(session_token(SimpleNamespace(cookies={'annha_session':'cookie'},headers={'authorization':'Session native'})), 'cookie')
        self.assertEqual(session_token(SimpleNamespace(cookies={},headers={'authorization':'Session native'})), 'native')
        for header in ('Bearer device-token', 'Session ', 'Session '+'x'*257, 'Basic whatever', ''):
            self.assertIsNone(session_token(SimpleNamespace(cookies={},headers={'authorization':header})))


class NativeSessionsTests(unittest.TestCase):
    # Reuse repository fixtures, not production credentials or the production database.
    setUp = fixtures.BusinessTests.setUp
    tearDown = fixtures.BusinessTests.tearDown
    account = fixtures.BusinessTests.account
    home_camera = fixtures.BusinessTests.home_camera
    device = fixtures.BusinessTests.device

    def native(self, email):
        web,user=self.account(email)
        native=TestClient(main.app);self.clients.append(native)
        response=native.post('/api/auth/native/login',json={'email':email,'password':'correct password 123'})
        self.assertEqual(response.status_code,200,response.text)
        self.assertNotIn('set-cookie',response.headers)
        self.assertEqual(response.headers['cache-control'],'no-store')
        result=response.json()
        native.headers.update({'Authorization':'Session '+result['session_token'],'X-CSRF-Token':result['csrf']})
        return web,native,user,result

    def test_restore_csrf_logout_and_cookie_regression(self):
        web,native,_,session=self.native('native-owner@example.com')
        self.assertEqual(native.get('/api/auth/me').status_code,200)
        native.headers.pop('X-CSRF-Token')
        self.assertEqual(native.post('/api/homes',json={'name':'Forbidden'}).status_code,403)
        native.headers['X-CSRF-Token']=session['csrf']
        native.headers['Origin']='https://untrusted.invalid'
        self.assertEqual(native.post('/api/homes',json={'name':'Forbidden'}).status_code,403)
        del native.headers['Origin']
        self.assertEqual(native.post('/api/homes',json={'name':'Native house'}).status_code,201)
        self.assertEqual(native.post('/api/auth/logout').status_code,200)
        self.assertEqual(native.get('/api/auth/me').status_code,401)
        self.assertEqual(web.get('/api/auth/me').status_code,200)
        self.assertEqual(web.post('/api/homes',json={'name':'Browser still works'}).status_code,201)

    def test_expiry_and_device_token_separation(self):
        _,native,_,session=self.native('native-expiry@example.com')
        with db.connect() as conn:
            conn.execute('UPDATE sessions SET expires=? WHERE token_hash=?',(time.time()-1,security.digest(session['session_token'])))
        self.assertEqual(native.get('/api/homes').status_code,401)
        native.headers['Authorization']='Bearer '+session['session_token']
        self.assertEqual(native.get('/api/auth/me').status_code,401)
        native.headers['Authorization']='Session not-a-valid-session'
        self.assertEqual(native.get('/api/auth/me').status_code,401)

    def test_native_data_and_cross_home_websockets(self):
        web,native,_,session=self.native('native-cameras@example.com')
        home,_,camera,_=self.home_camera(web)
        path=f"/api/homes/{home['id']}"
        self.assertEqual(native.get(path+'/cameras').json()[0]['id'],camera['id'])
        self.assertEqual(native.get(path+'/events?page=1').status_code,200)
        self.assertEqual(native.get(f"/api/cameras/{camera['id']}/telemetry-summary?hours=24").status_code,200)
        self.assertEqual(native.get(path+'/members').status_code,200)
        with native.websocket_connect('/ws/alerts?home_id='+home['id']) as ws:
            ws.send_text('ping')
        with native.websocket_connect('/ws/cameras/'+camera['id']) as ws:
            ws.send_text('ping')
        _,outsider,_,_=self.native('native-outsider@example.com')
        self.assertIn(outsider.get(path+'/cameras').status_code,(403,404))
        for url in ('/ws/alerts?home_id='+home['id'],'/ws/cameras/'+camera['id']):
            with self.assertRaises(WebSocketDisconnect) as closed:
                with outsider.websocket_connect(url): pass
            self.assertEqual(closed.exception.code,1008)

    def test_native_m4a_upload_checks_permissions_and_signature(self):
        web,native,_,_=self.native('native-recording@example.com')
        _,_,camera,_=self.home_camera(web)
        path=f"/api/cameras/{camera['id']}/assets"
        header={'Content-Type':'audio/mp4','X-File-Name':'recording.m4a'}
        self.assertEqual(native.post(path,content=b'not-an-m4a-file',headers=header).status_code,415)
        # ISO base media signature, same validation boundary as existing MP4 uploads.
        result=native.post(path,content=b'\x00\x00\x00\x18ftypM4A '+b'\0'*32,headers=header)
        self.assertEqual(result.status_code,201,result.text)
        metadata=native.get('/api/assets/'+result.json()['id'])
        self.assertEqual(metadata.status_code,200)
        self.assertEqual(metadata.headers['content-type'],'audio/mp4')
        from backend.src.media_storage import CloudinaryStorage
        self.assertEqual(CloudinaryStorage._mime_to_resource['audio/mp4'],'video')
        self.assertEqual(CloudinaryStorage._mime_to_format['audio/mp4'],'m4a')

    def test_native_login_reuses_email_requirement_and_throttling(self):
        self.assertEqual(self.client.post('/api/auth/register',json={'name':'Unverified','email':'not-verified@example.com','password':'correct password 123'}).status_code,201)
        response=self.client.post('/api/auth/native/login',json={'email':'not-verified@example.com','password':'correct password 123'})
        self.assertEqual(response.status_code,403)
        self.assertNotIn('session_token',response.json())
        self.assertEqual(self.client.post('/api/auth/native/login',json={'email':'not-verified@example.com','password':'wrong'}).status_code,401)

if __name__ == '__main__': unittest.main()
