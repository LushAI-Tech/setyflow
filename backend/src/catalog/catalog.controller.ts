import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { uuid } from '../common/validation.js';
import '../auth/auth.types.js';
import {
  type AddFromCatalogDto,
  addFromCatalogSchema,
  type SearchCatalogQuery,
  searchCatalogSchema,
} from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

/** The published catalog, for every signed-in user. */
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  search(@Query({ schema: searchCatalogSchema }) query: SearchCatalogQuery) {
    return this.catalog.search(query.q, query.theme);
  }

  /** Adds the song to your personal library, or a band's (`bandId`). 201 with the new song. */
  @Post(':catalogSongId/add')
  add(
    @CurrentUser('id') userId: string,
    @Param('catalogSongId', { schema: uuid }) catalogSongId: string,
    @Body({ schema: addFromCatalogSchema }) body: AddFromCatalogDto,
  ) {
    return this.catalog.addToLibrary(catalogSongId, userId, body);
  }
}
