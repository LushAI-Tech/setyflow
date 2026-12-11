import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { ProfileController } from './profile.controller.js';
import { UsersRepository } from './users.repository.js';

@Module({
  imports: [MediaModule],
  controllers: [ProfileController],
  providers: [UsersRepository],
  exports: [UsersRepository],
})
export class UsersModule {}
