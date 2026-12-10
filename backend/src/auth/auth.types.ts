import type { PublicUser } from '../users/users.repository.js';

// Types `@CurrentUser()` and the session's joined user across the app.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: PublicUser;
    sessionExtra: { user: PublicUser };
  }
}
