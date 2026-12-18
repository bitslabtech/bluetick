// CSS background for the splash screen (components/SplashScreen.jsx and its admin settings preview)
export function backgroundCss(c) {
    if (c.backgroundType === 'solid') return c.backgroundColor;
    if (c.backgroundType === 'gradient') return `linear-gradient(135deg, ${c.backgroundColor}, ${c.backgroundColor2})`;
    return `radial-gradient(circle at 50% 50%, ${c.backgroundColor2} 0%, ${c.backgroundColor} 62%)`;
}
