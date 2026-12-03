import asyncio
from contextlib import contextmanager
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from backend.src import pgapi

class EvidenceStagingTests(unittest.TestCase):
    def test_event_image_acknowledges_durable_staging_without_waiting_for_cloud(self):
        jpeg=b'\xff\xd8\xfffixture'
        class Request:
            headers={'content-type':'image/jpeg'}
            async def stream(self): yield jpeg
        class Result:
            def __init__(self,row): self.row=row
            def fetchone(self): return self.row
        class Connection:
            def execute(self,query,args=None):
                if 'SELECT id,name,status' in query:return Result(None)
                if 'retention_days' in query:return Result({'retention_days':30})
                if 'RETURNING id' in query:return Result({'id':'job-a'})
                return Result({'home_id':'home-a'})
        @contextmanager
        def connect(*args,**kwargs):yield Connection()
        provider=Mock(name='cloud');provider.name='cloudinary';provider.environment='test';provider.delivery_type='authenticated'
        provider.public_id.return_value='event-image';provider.resource_type.return_value='image'
        with tempfile.TemporaryDirectory() as directory, patch.object(pgapi.db,'MEDIA_ROOT',Path(directory)), patch.object(pgapi.db,'connect',connect), patch.object(pgapi.media_storage,'preferred_provider',return_value=provider), patch.object(pgapi.svc,'process_job') as process:
            result=asyncio.run(pgapi.write_asset(Request(),'home-a','camera-a','event-a'))
            self.assertEqual(result['status'],'uploading')
            process.assert_not_called()
            self.assertEqual(next((Path(directory)/'.staging').iterdir()).read_bytes(),jpeg)
