import { Module } from '@nestjs/common';
import { WritersController } from './writers.controller.js';
import { WritersService } from './writers.service.js';

@Module({
  controllers: [WritersController],
  providers: [WritersService],
  exports: [WritersService],
})
export class WritersModule {}
