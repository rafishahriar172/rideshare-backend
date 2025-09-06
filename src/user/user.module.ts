/* eslint-disable prettier/prettier */
import { Module } from '@nestjs/common';
import { UserController } from './user.controller';
import { AuditModule } from 'src/audit/audit.module';
import { UserService } from './user.service';

@Module({
  imports: [AuditModule],
  providers: [UserService],
  controllers: [UserController],
  exports: [UserService],
})
export class UserModule {}
