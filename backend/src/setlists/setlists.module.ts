import { Module } from '@nestjs/common';
import { BandsModule } from '../bands/bands.module.js';
import { UsersModule } from '../users/users.module.js';
import { SetlistAccess } from './setlist-access.service.js';
import { SetlistsController } from './setlists.controller.js';
import { SetlistsService } from './setlists.service.js';

@Module({
  imports: [BandsModule, UsersModule],
  controllers: [SetlistsController],
  providers: [SetlistAccess, SetlistsService],
  exports: [SetlistAccess],
})
export class SetlistsModule {}
