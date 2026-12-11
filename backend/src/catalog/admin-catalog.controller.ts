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
  type CreateCatalogSongDto,
  createCatalogSongSchema,
  type StartImportDto,
  startImportSchema,
  type UpdateCatalogSongDto,
  updateCatalogSongSchema,
} from './catalog.schemas.js';
import { CatalogImportService } from './catalog-import.service.js';
import { CatalogService } from './catalog.service.js';

/** Curating the catalog and running the importer. Admins only. */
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

  /** Entries per status, plus whether the importer is configured. */
  @Get('summary')
  async summary() {
    return {
      counts: await this.catalog.adminCounts(),
      importerConfigured: this.imports.configured,
    };
  }

  @Get('imports')
  listImports() {
    return this.imports.list();
  }

  /** Starts a background import. 202; poll `GET imports/:id` for progress. */
  @Post('imports')
  @HttpCode(HttpStatus.ACCEPTED)
  startImport(
    @CurrentUser('id') userId: string,
    @Body({ schema: startImportSchema }) body: StartImportDto,
  ) {
    return this.imports.start(userId, body);
  }

  @Get('imports/:importId')
  getImport(@Param('importId', { schema: uuid }) importId: string) {
    return this.imports.get(importId);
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
