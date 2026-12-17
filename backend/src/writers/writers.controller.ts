import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import '../auth/auth.types.js';
import { uuid } from '../common/validation.js';
import {
  type CreateWriterDto,
  createWriterSchema,
  type ListWritersQuery,
  listWritersSchema,
  type SearchWritersQuery,
  searchWritersSchema,
} from './writers.schemas.js';
import { type WriterDetails, WritersService } from './writers.service.js';

/** The shared directory of song writers (authors / composers). */
@Controller('writers')
export class WritersController {
  constructor(private readonly writers: WritersService) {}

  /** `?q=` matches names containing it; exact and prefix matches first. */
  @Get()
  search(@Query({ schema: searchWritersSchema }) query: SearchWritersQuery) {
    return this.writers.search(query.q);
  }

  /** Writers who are verified or have a published catalog song, a page at a time: verified first, then by name. */
  @Get('directory')
  list(@Query({ schema: listWritersSchema }) query: ListWritersQuery) {
    return this.writers.list(query);
  }

  // After `directory`, so it isn't read as an id.
  /** A writer's details and published catalog songs. Admins edit them under `/admin/writers`. */
  @Get(':writerId')
  get(
    @Param('writerId', { schema: uuid }) writerId: string,
  ): Promise<WriterDetails> {
    return this.writers.details(writerId, { publishedOnly: true });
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
