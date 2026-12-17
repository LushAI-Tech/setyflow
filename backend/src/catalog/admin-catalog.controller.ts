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
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { AdminGuard } from '../auth/admin.guard.js';
import { uuid } from '../common/validation.js';
import '../auth/auth.types.js';
import {
  type AdminListCatalogQuery,
  adminListCatalogSchema,
  type CatalogFromLinkDto,
  catalogFromLinkSchema,
  type CreateCatalogSongDto,
  createCatalogSongSchema,
  type StartImportDto,
  startImportSchema,
  type UpdateCatalogSongDto,
  updateCatalogSongSchema,
} from './catalog.schemas.js';
import { CatalogImportService } from './catalog-import.service.js';
import { CatalogService } from './catalog.service.js';

/** Curating the catalog and importing public-domain songs. Admins only. */
@Controller('admin/catalog')
@UseGuards(AdminGuard)
export class AdminCatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly imports: CatalogImportService,
  ) {}

  @Get()
  list(
    @Query({ schema: adminListCatalogSchema }) query: AdminListCatalogQuery,
  ) {
    return this.catalog.adminList(query);
  }

  /** Entries per status. */
  @Get('summary')
  async summary() {
    return { counts: await this.catalog.adminCounts() };
  }

  /** The bundled public-domain collections, and how much of each is already imported. */
  @Get('imports')
  listImports() {
    return this.imports.collections();
  }

  /** Adds a collection's songs as drafts, skipping any imported before. */
  @Post('imports')
  @HttpCode(HttpStatus.OK)
  startImport(
    @CurrentUser('id') userId: string,
    @Body({ schema: startImportSchema }) body: StartImportDto,
  ) {
    return this.imports.run(userId, body.collection);
  }

  // After the fixed paths above, so `summary` and `imports` aren't read as ids.
  @Get(':catalogSongId')
  get(@Param('catalogSongId', { schema: uuid }) catalogSongId: string) {
    return this.catalog.adminGet(catalogSongId);
  }

  /** Publishes immediately. */
  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createCatalogSongSchema }) body: CreateCatalogSongDto,
  ) {
    return this.catalog.create(userId, body);
  }

  /** Publishes the song on a supported site's page immediately. */
  @Post('from-link')
  createFromLink(
    @CurrentUser('id') userId: string,
    @Body({ schema: catalogFromLinkSchema }) body: CatalogFromLinkDto,
  ) {
    return this.catalog.createFromLink(userId, body);
  }

  @Patch(':catalogSongId')
  update(
    @CurrentUser('id') userId: string,
    @Param('catalogSongId', { schema: uuid }) catalogSongId: string,
    @Body({ schema: updateCatalogSongSchema }) body: UpdateCatalogSongDto,
  ) {
    return this.catalog.update(catalogSongId, userId, body);
  }

  @Delete(':catalogSongId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('catalogSongId', { schema: uuid }) catalogSongId: string,
  ) {
    await this.catalog.remove(catalogSongId);
  }
}
