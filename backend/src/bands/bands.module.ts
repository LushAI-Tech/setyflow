import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { UsersModule } from '../users/users.module.js';
import { BandsController } from './bands.controller.js';
import { BandsService } from './bands.service.js';

@Module({
  imports: [MediaModule, UsersModule],
  controllers: [BandsController],
  providers: [BandsService],
  exports: [BandsService],
})
export class BandsModule {}
