/**
 * Base URL of the Display Client. In demo mode it is served on the same origin under /display-app/,
 * which is required for localStorage and BroadcastChannel sync. Override with VITE_DISPLAY_APP_URL
 * when the display is deployed on its own Netlify site (then only the real backend can sync it).
 */
export const DISPLAY_APP_URL = (import.meta.env.VITE_DISPLAY_APP_URL as string | undefined) || '/display-app';
