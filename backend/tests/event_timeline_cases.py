"""Shared chronological timeline and authorization contract."""
from datetime import datetime, timedelta, timezone


def exercise_event_timeline(case):
    owner, _ = case.account('timeline-owner@example.test')
    _, _, _, provision = case.home_camera(owner)
    device = case.device(provision)
    payload = {'event_id': 'timeline-order', 'kind': 'fall', 'severity': 'warning',
               'observation': 'abnormal', 'sequence': 1,
               'observed_at': (datetime.now(timezone.utc)-timedelta(minutes=3)).isoformat()}
    response = device.post('/api/device/events', json=payload)
    case.assertEqual(response.status_code, 200, response.text)
    event = response.json()['id']
    path = f'/api/events/{event}'
    first = owner.post(path+'/actions', json={'action': 'note', 'note': 'Ghi chú cũ'})
    case.assertEqual(first.status_code, 200, first.text)
    payload.update(sequence=2, observed_at=datetime.now(timezone.utc).isoformat())
    response = device.post('/api/device/events', json=payload)
    case.assertEqual(response.status_code, 200, response.text)
    last = owner.post(path+'/actions', json={'action': 'note', 'note': 'Ghi chú mới'})
    case.assertEqual(last.status_code, 200, last.text)

    one = owner.get(path+'/timeline?page_size=2&page=1')
    two = owner.get(path+'/timeline?page_size=2&page=2')
    case.assertEqual(one.status_code, 200, one.text)
    case.assertEqual(two.status_code, 200, two.text)
    case.assertEqual((one.json()['total'], one.json()['total_pages']), (4, 2))
    rows = one.json()['items'] + two.json()['items']
    case.assertEqual(len({item['id'] for item in rows}), 4)
    dates = [datetime.fromisoformat(item['occurred_at'].replace('Z', '+00:00')) for item in rows]
    case.assertEqual(dates, sorted(dates, reverse=True))
    case.assertEqual({item['kind'] for item in rows}, {'update', 'action'})
    notes = [item for item in rows if item['kind']=='action']
    case.assertEqual([item['note'] for item in notes], ['Ghi chú mới', 'Ghi chú cũ'])
    case.assertTrue(all(item['user_name'] for item in notes))
    case.assertEqual(owner.get(path+'/timeline?page=3&page_size=2').json()['items'], [])
    for query in ('page=0', 'page_size=0', 'page_size=101'):
        case.assertEqual(owner.get(path+'/timeline?'+query).status_code, 422)
    outsider, _ = case.account('timeline-outsider@example.test')
    case.assertIn(outsider.get(path+'/timeline').status_code, (403, 404))
    case.assertEqual(device.get(path+'/timeline').status_code, 401)
    # Existing device-only history contract remains available to other clients.
    old = owner.get(path+'/updates').json()
    case.assertEqual([item['sequence'] for item in old['items']], [2, 1])
