import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import '../auth/auth.types.js';
import {
  type CreateWriterDto,
  createWriterSchema,
  type SearchWritersQuery,
  searchWritersSchema,
} from './writers.schemas.js';
import { WritersService } from './writers.service.js';

/** The shared directory of song writers (authors / composers). */
@Controller('writers')
export class WritersController {
  constructor(private readonly writers: WritersService) {}

  /** `?q=` matches names containing it; exact and prefix matches first. */
  @Get()
  search(@Query({ schema: searchWritersSchema }) query: SearchWritersQuery) {
    return this.writers.search(query.q);
  }

  /** Adds a writer, or returns the existing one with that name (200 instead of 201). */
  @Post()
  async create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createWriterSchema }) body: CreateWriterDto,
    @Res({ passthrough: true }) res: { status: (code: number) => unknown },
  ) {
    const { writer, created } = await this.writers.findOrCreate(
      body.name,
      userId,
    );
    if (!created) res.status(200);
    return writer;
  }
}
