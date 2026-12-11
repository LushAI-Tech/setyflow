import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { serveFile, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';
import { IMAGE_FOLDERS, type ImageFolder } from './media.service.js';

/** `<uuid>.<ext>`, the only names uploads are stored under. */
const IMAGE_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{2,5}$/;

/**
 * Serves uploaded images, for when no CDN or public bucket is set
 * (`MEDIA_PUBLIC_URL`). Public: avatars and band covers show to anyone the
 * page is shown to, and their keys are random.
 */
@Controller('media')
export class MediaController {
  constructor(private readonly disk: StorageDisk) {}

  @Public()
  // A page of band cards or members loads many at once.
  @SkipThrottle()
  @Get(':folder/:name')
  serve(
    @Param('folder') folder: string,
    @Param('name') name: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Only keys this app could have made: nothing else on the disk is reachable.
    if (
      !IMAGE_FOLDERS.includes(folder as ImageFolder) ||
      !IMAGE_NAME.test(name)
    ) {
      throw new NotFoundException();
    }
    return serveFile(this.disk, `${folder}/${name}`, {
      req,
      res,
      disposition: 'inline',
    });
  }
}
