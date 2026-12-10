import { ConflictException, Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import {
  EmailTakenError,
  type PublicUser,
  toPublicUser,
  UsersRepository,
} from '../users/users.repository.js';
import type { LoginDto, SignUpDto } from './auth.schemas.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /** Creates a password account. 409 when the email is already registered. */
  async register({
    email,
    password,
    displayName,
  }: SignUpDto): Promise<PublicUser> {
    const passwordHash = await this.passwordHasher.hash(password);
    try {
      const user = await this.users.create({
        email,
        displayName,
        passwordHash,
      });
      return toPublicUser(user);
    } catch (error) {
      if (error instanceof EmailTakenError) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  /**
   * The user for a correct email and password, else `null`. Unknown emails
   * and Google-only accounts (no password) take as long as a wrong password,
   * so response time doesn't reveal which emails are registered.
   */
  async verify({ email, password }: LoginDto): Promise<PublicUser | null> {
    const user = await this.users.findByEmail(email);
    const valid = await this.passwordHasher.verify(
      password,
      user?.passwordHash,
    );
    if (!valid || !user) return null;

    const rehash =
      user.passwordHash && this.passwordHasher.needsRehash(user.passwordHash)
        ? await this.passwordHasher.hash(password)
        : undefined;
    await this.users.recordLogin(user.id, rehash);
    return toPublicUser(user);
  }
}
