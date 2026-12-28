// The shared demo account (logged in through "Try the demo") is a private
// sandbox: the server refuses a few actions for it. These helpers let the UI
// switch those controls off up front instead of failing on click.

export const DEMO_HINT = 'Switched off in the demo. Create a free account to try it.';

export const isDemoUser = (user) => Boolean(user?.isDemo);

// Height of <DemoBanner /> (Tailwind h-10)
export const DEMO_BANNER_HEIGHT = '2.5rem';

// The demo account can only message the sample accounts.
export const demoCannotMessage = (user, other) =>
  isDemoUser(user) && Boolean(other) && !other.isDemoPersona;
