/**
 * Friends, chat, battles, groups and leaderboards are built for many users.
 * PrepArena now runs as a personal local app, so they're hidden from
 * navigation unless VITE_SOCIAL_FEATURES=true. Their routes still work.
 */
export const SOCIAL_FEATURES = import.meta.env.VITE_SOCIAL_FEATURES === 'true'
