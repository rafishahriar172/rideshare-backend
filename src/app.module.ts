/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/require-await */
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuditService } from './audit/audit.service';
import { AuditModule } from './audit/audit.module';
import { MailService } from './mail/mail.service';
import { MailModule } from './mail/mail.module';
import { UserService } from './user/user.service';
import { UserModule } from './user/user.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import configuration from './config/configuration';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthSecurityMiddleware } from './common/middleware/auth-security.middleware';
import { AuthPreprocessingMiddleware } from './common/middleware/auth-preprocessing.middleware';
import { TokenValidationMiddleware } from './common/middleware/token-validation.middleware';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      load: [configuration],
    }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.secret'),
        signOptions: {
          expiresIn: configService.get<string>('jwt.expiresIn'),
        },
      }),
      inject: [ConfigService],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000, // Time-to-live in milliseconds (1 minute)
        limit: 100, // Maximum number of requests within TTL
      },
    ]),
    AuthModule,
    PrismaModule,
    AuditModule,
    MailModule,
    UserModule,
  ],
  controllers: [AppController],
  providers: [AppService, AuditService, MailService, UserService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(
        AuthSecurityMiddleware,
        AuthPreprocessingMiddleware,
        TokenValidationMiddleware,
      )
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
