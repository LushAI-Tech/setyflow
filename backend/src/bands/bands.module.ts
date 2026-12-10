import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { BandsController } from './bands.controller.js';
import { BandsService } from './bands.service.js';

@Module({
  imports: [UsersModule],
  controllers: [BandsController],
  providers: [BandsService],
  exports: [BandsService],
})
export class BandsModule {}
