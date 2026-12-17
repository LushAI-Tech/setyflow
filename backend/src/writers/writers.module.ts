import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard.js';
import { MediaModule } from '../media/media.module.js';
import { AdminWritersController } from './admin-writers.controller.js';
import { WritersController } from './writers.controller.js';
import { WritersService } from './writers.service.js';

@Module({
  imports: [MediaModule],
  controllers: [WritersController, AdminWritersController],
  providers: [WritersService, AdminGuard],
  exports: [WritersService],
})
export class WritersModule {}
