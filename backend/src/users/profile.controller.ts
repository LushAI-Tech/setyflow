import {
  Body,
  Controller,
  Delete,
  Patch,
  Put,
  UploadedFile,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { StoredUpload } from '@nestjs/storage';
import { MediaService, UploadImage } from '../media/media.service.js';
import {
  type UpdateProfileDto,
  updateProfileSchema,
} from './profile.schemas.js';
import {
  type PublicUser,
  toPublicUser,
  UsersRepository,
} from './users.repository.js';

/** The signed-in user's own profile. */
@Controller('me')
export class ProfileController {
  constructor(
    private readonly users: UsersRepository,
    private readonly media: MediaService,
  ) {}

  /** Updates your display name. */
  @Patch()
  async update(
    @CurrentUser('id') userId: string,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileDto,
  ): Promise<PublicUser> {
    return toPublicUser(await this.users.updateProfile(userId, body));
  }

  /**
   * Uploads a profile picture: multipart, the file in the `image` field (JPEG,
   * PNG, WebP, GIF or AVIF, up to 5 MB). Replaces and deletes any previous one.
   */
  @Put('avatar')
  @UploadImage('avatars')
  async setAvatar(
    @CurrentUser('id') userId: string,
    @UploadedFile() upload: StoredUpload | undefined,
  ): Promise<PublicUser> {
    const file = this.media.requireUpload(upload);
    const { user, previousKey } = await this.media.saveOrDiscard(file, () =>
      this.users.setAvatar(userId, {
        key: file.key,
        url: this.media.urlFor(file.key),
      }),
    );
    await this.media.remove(previousKey);
    return toPublicUser(user);
  }

  /** Removes the profile picture. */
  @Delete('avatar')
  async removeAvatar(@CurrentUser('id') userId: string): Promise<PublicUser> {
    const { user, previousKey } = await this.users.setAvatar(userId, null);
    await this.media.remove(previousKey);
    return toPublicUser(user);
  }
}
