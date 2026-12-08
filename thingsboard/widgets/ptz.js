self.onInit = function () {
    const root = self.ctx.$container[0].querySelector('.annha-ptz');
    const buttons = Array.from(root.querySelectorAll('[data-direction]'));
    const result = root.querySelector('[data-result]');
    const angles = root.querySelector('[data-angles]');
    const step = root.querySelector('select');
    self.send = event => {
        if (self.command) return;
        const direction = event.currentTarget.dataset.direction;
        const params = direction === 'CENTER' ? {direction} : {direction, degrees:Number(step.value)};
        const show = (message, error) => {
            result.textContent = message;
            result.dataset.error = String(error);
        };
        const done = () => {
            self.command = null;
            buttons.forEach(button => button.disabled = false);
        };
        buttons.forEach(button => button.disabled = true);
        show('Đang chờ thiết bị…', false);
        const request = self.ctx.controlApi.sendTwoWayCommand('annha_ptz', params, 6000).subscribe({
            next: response => {
                show(response?.detail || 'Thiết bị trả phản hồi không hợp lệ.', response?.ok !== true);
                if (response?.ok === true) angles.textContent = 'Pan ' + response.pan + '° · Tilt ' + response.tilt + '°';
                self.ctx.controlApi.completedCommand();
                done();
            },
            error: err => {
                show(err?.error?.message || err?.message || 'Thiết bị không phản hồi.', true);
                done();
            },
        });
        if (!request.closed) self.command = request;
    };
    buttons.forEach(button => button.addEventListener('click', self.send));
    self.cleanup = () => buttons.forEach(button => button.removeEventListener('click', self.send));
};
self.onDestroy = function () {
    self.command?.unsubscribe();
    self.cleanup?.();
};
self.typeParameters = function () { return {singleEntity:true, dataKeysOptional:true}; };
