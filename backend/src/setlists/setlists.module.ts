import { Module } from '@nestjs/common';
import { BandsModule } from '../bands/bands.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { UsersModule } from '../users/users.module.js';
import { WritersModule } from '../writers/writers.module.js';
import { LiveSyncHub } from './live-sync.hub.js';
import { LiveSyncService } from './live-sync.service.js';
import { SetlistAccess } from './setlist-access.service.js';
import { SetlistMembersService } from './setlist-members.service.js';
import { SetlistsController } from './setlists.controller.js';
import { SetlistsService } from './setlists.service.js';

@Module({
  imports: [BandsModule, CatalogModule, UsersModule, WritersModule],
  controllers: [SetlistsController],
  providers: [
    SetlistAccess,
    SetlistsService,
    SetlistMembersService,
    LiveSyncHub,
    LiveSyncService,
  ],
  exports: [SetlistAccess],
})
export class SetlistsModule {}
