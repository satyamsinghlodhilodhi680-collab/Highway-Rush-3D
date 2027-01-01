import test from 'node:test';
import assert from 'node:assert/strict';
import { getViewportSize } from '../viewport.js';

test('uses the game surface dimensions for portrait viewports', () => {
    const viewport = getViewportSize({
        getBoundingClientRect: () => ({ width: 390, height: 844 })
    });

    assert.deepEqual(viewport, { width: 390, height: 844, isPortrait: true });
});

test('keeps landscape viewports landscape for desktop layouts', () => {
    const viewport = getViewportSize({
        getBoundingClientRect: () => ({ width: 1440, height: 900 })
    });

    assert.deepEqual(viewport, { width: 1440, height: 900, isPortrait: false });
});
