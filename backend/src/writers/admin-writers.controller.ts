import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
} from '@nestjs/common';
import type { StoredUpload } from '@nestjs/storage';
import { AdminGuard } from '../auth/admin.guard.js';
import { uuid } from '../common/validation.js';
import { MediaService, UploadImage } from '../media/media.service.js';
import {
  type AdminListWritersQuery,
  adminListWritersSchema,
  type MergeWriterDto,
  mergeWriterSchema,
  type UpdateWriterDto,
  updateWriterSchema,
} from './writers.schemas.js';
import { type WriterDetails, WritersService } from './writers.service.js';

/** Details about song writers, shared by everyone's songs. Admins only. */
@Controller('admin/writers')
@UseGuards(AdminGuard)
export class AdminWritersController {
  constructor(
    private readonly writers: WritersService,
    private readonly media: MediaService,
  ) {}

  /** Every writer, with how many songs credit them. `?filter=unused` finds the ones to delete. */
  @Get()
  list(
    @Query({ schema: adminListWritersSchema }) query: AdminListWritersQuery,
  ) {
    return this.writers.adminList(query);
  }

  @Get(':writerId')
  get(
    @Param('writerId', { schema: uuid }) writerId: string,
  ): Promise<WriterDetails> {
    return this.writers.details(writerId);
  }

  @Patch(':writerId')
  update(
    @Param('writerId', { schema: uuid }) writerId: string,
    @Body({ schema: updateWriterSchema }) body: UpdateWriterDto,
  ): Promise<WriterDetails> {
    return this.writers.update(writerId, body);
  }

  /** Moves a duplicate's songs to another writer and deletes it. Can't be undone. */
  @Post(':writerId/merge')
  @HttpCode(HttpStatus.OK)
  async merge(
    @Param('writerId', { schema: uuid }) writerId: string,
    @Body({ schema: mergeWriterSchema }) body: MergeWriterDto,
  ): Promise<WriterDetails> {
    const { writer, unusedKey } = await this.writers.merge(
      writerId,
      body.intoId,
    );
    await this.media.remove(unusedKey);
    return writer;
  }

  /** Deletes a writer no song credits; 409 while one does. */
  @Delete(':writerId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('writerId', { schema: uuid }) writerId: string,
  ): Promise<void> {
    await this.media.remove(await this.writers.remove(writerId));
  }

  /**
   * Uploads a photo: multipart, the file in the `image` field (up to 5 MB).
   * Replaces and deletes any previous one.
   */
  @Put(':writerId/photo')
  @UploadImage('writers')
  async setPhoto(
    @Param('writerId', { schema: uuid }) writerId: string,
    @UploadedFile() upload: StoredUpload | undefined,
  ): Promise<WriterDetails> {
    const file = this.media.requireUpload(upload);
    const { writer, previousKey } = await this.media.saveOrDiscard(file, () =>
      this.writers.setPhoto(writerId, {
        key: file.key,
        url: this.media.urlFor(file.key),
      }),
    );
    await this.media.remove(previousKey);
    return writer;
  }

  @Delete(':writerId/photo')
  async removePhoto(
    @Param('writerId', { schema: uuid }) writerId: string,
  ): Promise<WriterDetails> {
    const { writer, previousKey } = await this.writers.setPhoto(writerId, null);
    await this.media.remove(previousKey);
    return writer;
  }
}
