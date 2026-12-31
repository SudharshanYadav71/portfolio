import { useLayoutEffect, useRef } from 'react';

// Positions are measured in card spacings, so a resize never changes the active project.
const wrap = (value, count) => value - count * Math.floor(value / count + 0.5);

export default function useGalleryRope(strip, cord, paused) {
    const motion = useRef({ position: 0, target: 0, dragged: false });
    useLayoutEffect(() => {
        const row = strip.current;
        const line = cord.current;
        const cards = Array.from(row.children);
        const count = cards.length / 2;
        const state = motion.current;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        let width, height, step, frame, pointer;
        let last = performance.now();
        let swing = 0;

        function resize() {
            width = row.clientWidth;
            height = row.clientHeight;
            step = Math.max(width / 9, cards[0].offsetWidth * 1.38);
            draw();
        }

        function draw() {
            if (!width) return;
            const sag = height * .06 + Math.abs(swing) * .65;
            line.style.height = sag + 'px';
            // The cord is a quadratic Bezier with its control point at twice the sag.
            // Paint a second copy outside the central six slots for a seamless loop.
            for (let i = 0; i < count; i++) {
                const slot = wrap(i - state.position, count);
                for (let copy = 0; copy < 2; copy++) {
                    const card = cards[i + copy * count];
                    const offset = (copy ? slot + (slot < 0 ? count : -count) : slot) * step;
                    const x = 2 * offset / width;
                    const depth = Math.max(.6, 1 - .34 * x * x);
                    const y = sag * (1 - x * x);
                    card.style.transform = 'translate3d(calc(-50% + ' + offset + 'px),' + y + 'px,0) scale(' + depth + ')';
                    card.style.setProperty('--pull', swing + 'deg');
                }
            }
        }

        function animate(now) {
            const dt = Math.min(.05, Math.max(.001, (now - last) / 1000));
            last = now;
            const delta = state.target - state.position;
            const move = reduced.matches ? delta : delta * (1 - Math.exp(-dt * (pointer ? 30 : 8)));
            state.position += move;
            const lean = reduced.matches ? 0 : Math.max(-7, Math.min(7, -move / dt * 1.6));
            swing += (lean - swing) * (1 - Math.exp(-dt * 10));
            frame = null;
            if (Math.abs(delta) > .0003 || Math.abs(swing) > .01) schedule();
            else {
                swing = 0;
                state.position = state.target;
            }
            draw();
        }

        function schedule() {
            if (frame == null) frame = requestAnimationFrame(animate);
        }

        function down(e) {
            if (!e.isPrimary || e.button !== 0) return;
            state.dragged = false;
            state.target = state.position;
            pointer = { id: e.pointerId, start: e.clientX, x: e.clientX, time: e.timeStamp, speed: 0 };
            // Capture on the original button so a tap still generates its normal click.
            (e.target.closest('button') || row).setPointerCapture(e.pointerId);
        }

        function move(e) {
            if (e.pointerId !== pointer?.id) return;
            if (!state.dragged && Math.abs(e.clientX - pointer.start) < 6) return;
            state.dragged = true;
            row.classList.add('is-pulling');
            const dx = (pointer.x - e.clientX) / step;
            pointer.speed = dx / Math.max(8, e.timeStamp - pointer.time);
            pointer.x = e.clientX;
            pointer.time = e.timeStamp;
            state.target += dx;
            schedule();
        }

        function release(e) {
            if (e.pointerId !== pointer?.id) return;
            if (state.dragged && !reduced.matches && e.type === 'pointerup' && e.timeStamp - pointer.time < 90) {
                state.target += Math.max(-1.5, Math.min(1.5, pointer.speed * 145));
            }
            row.classList.remove('is-pulling');
            pointer = null;
            schedule();
        }

        function wheel(e) {
            if (e.ctrlKey || pointer) return;
            if (e.cancelable) e.preventDefault();
            const amount = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            const pixels = amount * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
            state.target += pixels / step;
            schedule();
        }

        function focus(e) {
            if (pointer || !e.target.matches(':focus-visible')) return;
            const index = cards.indexOf(e.target);
            if (index < 0) return;
            state.target += wrap(index - state.target, count);
            schedule();
        }

        function key(e) {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
            if (!row.contains(e.target) && e.target !== document.body) return;
            e.preventDefault();
            const next = Math.round(state.target) + (e.key === 'ArrowLeft' ? -1 : 1);
            state.target = next;
            cards[((next % count) + count) % count].focus({ preventScroll: true });
            schedule();
        }

        const observer = new ResizeObserver(resize);
        observer.observe(row);
        resize();
        const events = { pointerdown: down, pointermove: move, pointerup: release, pointercancel: release, lostpointercapture: release, wheel, focusin: focus };
        if (!paused) {
            for (const [type, handler] of Object.entries(events)) row.addEventListener(type, handler);
            window.addEventListener('keydown', key);
        }
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
            for (const [type, handler] of Object.entries(events)) row.removeEventListener(type, handler);
            window.removeEventListener('keydown', key);
        };
    }, [strip, cord, paused]);
    return motion;
}
