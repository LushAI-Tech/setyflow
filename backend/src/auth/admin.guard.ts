import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { PublicUser } from '../users/users.repository.js';

/**
 * Lets only catalog admins through. Reads the user the global authentication
 * guard put on the request (the session store reloads it from the database on
 * every request, so revoking `is_admin` takes effect at once).
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context
      .switchToHttp()
      .getRequest<{ user?: PublicUser }>().user;
    if (!user?.isAdmin) throw new ForbiddenException('Admins only');
    return true;
  }
}
