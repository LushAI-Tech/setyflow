import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PeopleSearch } from './people-search.js';
import { ProfileController } from './profile.controller.js';
import { UsersRepository } from './users.repository.js';

@Module({
  imports: [MediaModule],
  controllers: [ProfileController],
  providers: [UsersRepository, PeopleSearch],
  exports: [UsersRepository, PeopleSearch],
})
export class UsersModule {}
