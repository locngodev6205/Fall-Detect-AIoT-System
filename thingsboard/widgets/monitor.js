self.onInit = function () {
    const root = self.ctx.$container[0].querySelector('.annha-monitor');
    const elements = Object.fromEntries(Array.from(root.querySelectorAll('[data-field]'), e => [e.dataset.field, e]));
    const enabled = v => v === true || v === 'true';
    const number = (v, digits, suffix) => v !== undefined && v !== null && v !== '' && Number.isFinite(+v)
        ? (+v).toFixed(digits) + suffix : '—';
    const percent = v => number(v === undefined ? undefined : 100 * Number(v), 1, '%');
    const date = v => Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'}) : '—';
    const labels = {FALL:'Nghi ngờ té ngã', NORMAL:'Bình thường', NO_PERSON:'Không có người', WARMING_UP:'Đang lấy mẫu',
        OFFLINE:'Camera gián đoạn', ACTIVE:'Di chuyển', STILL:'Đang đứng/ngồi yên', INACTIVE:'Bất động',
        RECOVERED:'Đã phục hồi', UNKNOWN:'Chưa xác định', IMMOBILITY:'Bất động', ENVIRONMENT:'Môi trường'};
    const update = () => {
        const values = {};
        for (const series of self.ctx.data || []) {
            if (series.data.length) values[series.dataKey.name] = series.data[series.data.length - 1][1];
        }
        function put(key, text) { elements[key].textContent = text; }
        const age = Date.now() - Date.parse(values.observed_at);
        const fresh = age >= -5000 && age <= 8000;
        const online = fresh && values.status === 'ONLINE';
        const sensorAge = Date.now() - Date.parse(values.sensor_observed_at);
        const sensorFresh = sensorAge >= -5000 && sensorAge <= 90000;
        put('device', self.ctx.datasources?.[0]?.entityName || self.ctx.settings.deviceName || 'Raspberry Pi');
        put('status', online ? 'Đang trực tiếp' : (fresh ? 'Camera ngoại tuyến' : 'Dữ liệu đã cũ / chờ kết nối'));
        elements.status.dataset.state = online ? 'ONLINE' : 'STALE';
        put('ai', online ? labels[values.ai_state] || 'Chưa xác định' : '—');
        elements.ai.dataset.state = online ? values.ai_state : '';
        put('person', online ? enabled(values.person_present) ? 'Có người' : 'Không có người' : '');
        put('score', online && enabled(values.fall_score_valid) ? percent(values.fall_prob) : 'N/A');
        put('threshold', 'Ngưỡng ' + (online ? percent(values.fall_threshold) : '—'));
        put('fps', online ? number(values.fps, 1, ' FPS') : '—');
        const tracking = {manual_hold:'Điều khiển tay', disabled:'Tắt bám người', night_mode:'Chế độ ban đêm', tracking:'Đang bám người', active:'Đang bám người'};
        put('tracking', online ? tracking[values.tracking_state] || '—' : '');
        put('still', online ? labels[values.immobility_state] || 'Chưa xác định' : '—');
        put('duration', online ? number(values.immobile_seconds, 1, ' giây') : '');
        put('alert', values.last_alert_event ? 'Cảnh báo gần nhất: ' + (labels[values.last_alert_event] || '—') + ' · ' + date(values.last_alert_time) : 'Chưa ghi nhận cảnh báo trong phiên Edge này');
        put('updated', 'Camera · ' + date(values.observed_at));
        const status = {VALID:'Có số đo', PARTIAL:'Thiếu một số cảm biến', DISCONNECTED:'Chưa kết nối Arduino', NO_DATA:'Chưa có số đo hợp lệ'};
        put('sensors', sensorFresh ? (status[values.sensor_status] || 'Chờ dữ liệu') + ' · ' + date(values.sensor_observed_at) : 'Chưa có số đo mới');
        for (const [key, suffix] of [['temperature',' °C'], ['humidity',' % RH'], ['gas',' ADC']]) {
            put(key, sensorFresh && enabled(values[key + '_valid']) ? number(values['live_' + key], 1, suffix) : '—');
        }
    };
    self.onDataUpdated = update;
    self.timer = setInterval(update, 1000);
    update();
};
self.onDestroy = function () { clearInterval(self.timer); };
