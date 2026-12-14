import {onCleanup} from 'solid-js';

// Long enough that a normal press never trips it, short enough that the menu still
// feels like a response to holding the button rather than a delay.
export const LONG_PRESS_MS = 600;

// OK held on one target. Held for LONG_PRESS_MS it runs the long action once, and the release
// after that does nothing. Released sooner it runs the short action, RELEASE_GAP_MS after the
// release: IR remotes (Sofabaton) send a held OK as press/release pairs about 100ms apart, not one
// long press, so a press back on the same target within the gap carries the hold on, counted from
// its first press. Key repeats during the hold are dropped, and the timers stop with the component.
export const RELEASE_GAP_MS = 250;
export const holdPress = () => {
	let held = null;
	let down = false;
	let fired = false;
	let since = 0;
	let timer = null;
	let shortTimer = null;
	let pendingShort = null;
	const stop = () => {
		clearTimeout(timer);
		clearTimeout(shortTimer);
		timer = null;
		shortTimer = null;
	};
	const cancel = () => {
		stop();
		held = null;
		down = false;
		pendingShort = null;
	};
	onCleanup(stop);
	const arm = (target, onLong, wait) => {
		timer = setTimeout(() => {
			timer = null;
			clearTimeout(shortTimer);
			shortTimer = null;
			pendingShort = null;
			fired = true;
			onLong(target);
		}, Math.max(0, wait));
	};
	return {
		cancel,
		start: (target, onLong) => {
			if (held && down) return;
			// Back on the same target within the gap: the same hold, still timed from its first press
			if (held === target && !fired && pendingShort) {
				clearTimeout(shortTimer);
				shortTimer = null;
				pendingShort = null;
				down = true;
				arm(target, onLong, LONG_PRESS_MS - (Date.now() - since));
				return;
			}
			// Another target's short press still waiting goes through first
			if (pendingShort) {
				const run = pendingShort;
				cancel();
				run();
			}
			stop();
			held = target;
			down = true;
			fired = false;
			since = Date.now();
			arm(target, onLong, LONG_PRESS_MS);
		},
		// False when nothing is held, so the release goes on to whatever handles it next.
		end: (onShort) => {
			if (!held || !down) return false;
			down = false;
			clearTimeout(timer);
			timer = null;
			if (fired) {
				held = null;
				return true;
			}
			const target = held;
			pendingShort = () => onShort(target);
			shortTimer = setTimeout(() => {
				const run = pendingShort;
				shortTimer = null;
				pendingShort = null;
				held = null;
				if (run) run();
			}, RELEASE_GAP_MS);
			return true;
		}
	};
};

// Up or Down held in the guide moves a row at a time for HOLD_BEFORE_PAGING_MS, then a page at a
// time, but no faster than one page per HELD_PAGE_EVERY_MS however quickly the remote repeats.
// Older engines don't flag repeats, so a key counts as held from its press until its release.
export const HOLD_BEFORE_PAGING_MS = 1500;
export const HELD_PAGE_EVERY_MS = 350;
export const heldPaging = () => {
	let held = null;
	let pagesFrom = 0;
	let pagedAt = 0;
	return {
		// 0 moves one row, dir pages that way, and null drops a repeat while the last page settles.
		step: (e, dir, now = Date.now()) => {
			const repeat = e.repeat || held === e.keyCode;
			held = e.keyCode;
			if (!repeat) {
				pagesFrom = now + HOLD_BEFORE_PAGING_MS;
				pagedAt = 0;
				return 0;
			}
			if (now < pagesFrom) return 0;
			if (now - pagedAt < HELD_PAGE_EVERY_MS) return null;
			pagedAt = now;
			return dir;
		},
		release: (e) => {
			if (e.keyCode === held) held = null;
		}
	};
};
