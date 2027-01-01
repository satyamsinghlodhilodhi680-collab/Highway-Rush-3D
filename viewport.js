export function getViewportSize(element) {
    const bounds = element.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));

    return {
        width,
        height,
        isPortrait: height > width
    };
}
