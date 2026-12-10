import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import type { PublicUser } from '../users/users.repository.js';
import './auth.types.js';

/** Signs requests in from the session cookie. The user comes joined from the store. */
@Injectable()
export class SessionAuth extends SessionCookieProvider<PublicUser> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  protected validate(session: SessionRecord): PublicUser | null {
    return session.extra?.user ?? null;
  }
}
