// "Splash already played in this tab" marks (sessionStorage), used by components/SplashScreen.jsx.
// Cleared on sign-out so the dashboard splash plays again after the next sign-in in the same tab.
const key = (place) => `splash_seen_${place}`;

export function splashSeen(place) {
    try { return !!sessionStorage.getItem(key(place)); } catch { return false; } // private mode
}

export function markSplashSeen(place) {
    try { sessionStorage.setItem(key(place), '1'); } catch { /* private mode */ }
}

export function resetSplashSeen(place = 'dashboard') {
    try { sessionStorage.removeItem(key(place)); } catch { /* private mode */ }
}
