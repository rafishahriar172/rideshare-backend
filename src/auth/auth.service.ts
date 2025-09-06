/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unused-vars */
import { 
  Injectable, 
  UnauthorizedException, 
  BadRequestException,
  ConflictException,
  ForbiddenException 
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';
import { UserService } from '../user/user.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { 
  LoginDto, 
  RegisterDto, 
  RefreshTokenDto,
  GoogleAuthDto,
  ChangePasswordDto 
} from './dto';
import { JwtPayload, AuthResponse } from './auth/auth.type';
import { UserRole } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly MAX_LOGIN_ATTEMPTS = 5;
  private readonly LOCK_TIME = 30 * 60 * 1000; // 30 minutes  

  constructor(
    private prisma: PrismaService,
    private userService: UserService,
    private jwtService: JwtService,
    private config: ConfigService,
    private auditService: AuditService,
    private mailService: MailService,
  ) {}

  async registerRenterBorrower(dto: RegisterDto, ipAddress?: string): Promise<AuthResponse> {
    // Check if user already exists
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: dto.email },          
        ],
      },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const passwordHash = await argon2.hash(dto.password);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        first_name: dto.first_Name?? '' , // Fixed: was dto.first_Name
        last_name: dto.last_Name?? '',   // Fixed: was dto.last_Name
        password_hash: passwordHash, // Fixed: was passwordHash
      },
    });

    const userRoleRenter = await this.prisma.userRoleMap.create({
      data: {
        userId: user.id,
        role: UserRole.renter,
      },
    });

    const userRoleBorrower = await this.prisma.userRoleMap.create({
      data: {
        userId: user.id,
        role: UserRole.borrower,
      },
    });

    // Log registration
    await this.auditService.log({
      userId: user.id,
      action: 'USER_REGISTERED',
      entity: 'User',
      entityId: user.id,
      ipAddress,
    });

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email?? ''); // Fixed: was user.email
    
    // Save refresh token
    await this.saveRefreshToken(user.id, tokens.refreshToken, ipAddress);

    const confirmationLink = `${process.env.CORS_ORIGIN}/confirm?token=${user.id}`;

    await this.mailService.sendUserConfirmation(
      user.email??'',
      `${user.first_name} ${user.last_name}`, // Fixed: was user.username
      confirmationLink,
    );

    return {
      user: this.excludePassword(user),
      ...tokens,
    };
  }

  async registerDriver(dto: RegisterDto, ipAddress?: string): Promise<AuthResponse> {
    // Check if user already exists
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: dto.email },          
        ],
      },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const passwordHash = await argon2.hash(dto.password);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        first_name: dto.first_Name?? '' , // Fixed: was dto.first_Name
        last_name: dto.last_Name?? '',   // Fixed: was dto.last_Name
        password_hash: passwordHash, // Fixed: was passwordHash
      },
    });

    const userRole = await this.prisma.userRoleMap.create({
      data: {
        userId: user.id,
        role: UserRole.driver,
      },
    });

    // Log registration
    await this.auditService.log({
      userId: user.id,
      action: 'USER_REGISTERED',
      entity: 'User',
      entityId: user.id,
      ipAddress,
    });

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email?? ''); // Fixed: was user.email
    
    // Save refresh token
    await this.saveRefreshToken(user.id, tokens.refreshToken, ipAddress);

    const confirmationLink = `${process.env.CORS_ORIGIN}/confirm?token=${user.id}`;

    await this.mailService.sendUserConfirmation(
      user.email??'',
      `${user.first_name} ${user.last_name}`, // Fixed: was user.username
      confirmationLink,
    );

    

    return {
      user: this.excludePassword(user),
      ...tokens,
    };
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.password_hash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Check if account is locked
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException('Account is temporarily locked due to too many failed login attempts');
    }

    // Verify password
    const isPasswordValid = await argon2.verify(user.password_hash, dto.password);

    if (!isPasswordValid) {
      await this.handleFailedLogin(user.id);
      throw new UnauthorizedException('Invalid credentials');
    }

    // Reset login attempts on successful login
    await this.resetLoginAttempts(user.id);

    // Check user status
    if (user.is_active !== true) {
      throw new ForbiddenException('Account is not active');
    }

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email?? ''); // Fixed: was user.email
    
    // Save refresh token and create session
    await this.saveRefreshToken(user.id, tokens.refreshToken, ipAddress, userAgent);

    // Log successful login
    await this.auditService.log({
      userId: user.id,
      action: 'USER_LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress,
      userAgent,
    });

    return {
      user: this.excludePassword(user),
      ...tokens,
    };
  }

  async googleAuth(dto: GoogleAuthDto, ipAddress?: string): Promise<AuthResponse> {
    let user = await this.prisma.user.findUnique({
      where: { googleId: dto.googleId },
    });

    if (!user) {
      // Check if user exists with same email
      user = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });

      if (user) {
        // Link Google account to existing user
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            googleId: dto.googleId,
            profile_image: dto.profileImage,
            is_verified: true,
          },
        });
      } else {
        // Create new user
        user = await this.prisma.user.create({
          data: {
            email: dto.email,
            googleId: dto.googleId,
            first_name: dto.firstName?? '',
            last_name: dto.lastName?? '',
            profile_image: dto.profileImage,
            is_verified: true,
          },
        });

        // Log registration
        await this.auditService.log({
          userId: user.id,
          action: 'USER_GOOGLE_REGISTERED',
          entity: 'User',
          entityId: user.id,
          ipAddress,
        });
      }
    }

    // Check user status
    if (user.is_active !== true) {
      throw new ForbiddenException('Account is not active');
    }

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.email?? '');
    
    // Save refresh token
    await this.saveRefreshToken(user.id, tokens.refreshToken, ipAddress);

    // Log Google login
    await this.auditService.log({
      userId: user.id,
      action: 'USER_GOOGLE_LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress,
    });

    return {
      user: this.excludePassword(user),
      ...tokens,
    };
  }

  async refreshTokens(dto: RefreshTokenDto, ipAddress?: string): Promise<AuthResponse> {
    try {
      const payload = this.jwtService.verify(dto.refreshToken, {
        secret: this.config.get('jwt.refreshSecret'),
      });

      // Check if refresh token exists and is valid
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { token_hash: dto.refreshToken },
        include: { user: true },
      });

      if (!storedToken || storedToken.revoked || storedToken.expires_at < new Date()) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const user = storedToken.user;

      if (!user || user.is_active !== true) {
        throw new UnauthorizedException('User not found or inactive');
      }

      // Revoke old refresh token
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revoked: true },
      });

      // Generate new tokens
      const tokens = await this.generateTokens(user.id, user.email?? '');
      
      // Save new refresh token
      await this.saveRefreshToken(user.id, tokens.refreshToken, ipAddress);

      return {
        user: this.excludePassword(user),
        ...tokens,
      };
    } catch (error) {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async logout(userId: string, refreshToken?: string, ipAddress?: string): Promise<void> {
    // Revoke specific refresh token if provided
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { 
          userId,
          token_hash: refreshToken,
          revoked: false,
        },
        data: { revoked: true },
      });
    } else {
      // Revoke all refresh tokens for user
      await this.prisma.refreshToken.updateMany({
        where: { 
          userId,
          revoked: false,
        },
        data: { revoked: true },
      });
    }

    // Log logout
    await this.auditService.log({
      userId,
      action: 'USER_LOGOUT',
      entity: 'User',
      entityId: userId,
      ipAddress,
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto, ipAddress?: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || !user.password_hash) {
      throw new BadRequestException('User not found or password not set');
    }

    // Verify current password
    const isCurrentPasswordValid = await argon2.verify(user.password_hash, dto.currentPassword);
    if (!isCurrentPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // Hash new password
    const newPasswordHash = await argon2.hash(dto.newPassword);

    // Update password
    await this.prisma.user.update({
      where: { id: userId },
      data: { 
        password_hash: newPasswordHash,
      },
    });

    // Revoke all existing refresh tokens to force re-login
    await this.prisma.refreshToken.updateMany({
      where: { 
        userId,
        revoked: false,
      },
      data: { revoked: true },
    });

    // Log password change
    await this.auditService.log({
      userId,
      action: 'PASSWORD_CHANGED',
      entity: 'User',
      entityId: userId,
      ipAddress,
    });
  }

  async validateUser(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || user.is_active !== true) {
      throw new UnauthorizedException('User not found or inactive');
    }

    return this.excludePassword(user);
  }

  async confirmEmail(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (user.is_verified) {
      throw new BadRequestException('Email is already confirmed');
    }

    // Update user email verification status
    await this.prisma.user.update({
      where: { id: userId },
      data: { is_verified: true },
    });

    // Log email confirmation
    await this.auditService.log({
      userId,
      action: 'EMAIL_CONFIRMED',
      entity: 'User',
      entityId: userId,
    });
  }

  async testEmailService(): Promise<boolean> {
    return this.mailService.testConnection();
  }

  private async generateTokens(userId: string, email: string) {
    const payload: JwtPayload = {
      sub: userId,
      email,
      iat: Math.floor(Date.now() / 1000),
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.config.get('jwt.secret'),
        expiresIn: this.config.get('jwt.expiresIn'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.config.get('jwt.refreshSecret'),
        expiresIn: this.config.get('jwt.refreshExpiresIn'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async saveRefreshToken(
    userId: string, 
    refreshToken: string, 
    ipAddress?: string,
    userAgent?: string
  ): Promise<void> {
    // Clean up expired tokens first
    await this.prisma.refreshToken.deleteMany({
      where: {
        userId,
        OR: [
          { expires_at: { lt: new Date() } },
          { revoked: true },
        ],
      },
    });

    // Create new refresh token record
    await this.prisma.refreshToken.create({      
      data: { 
        userId, 
        token_hash: refreshToken, 
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days expiration
        revoked: false,
      },
    });

    // Keep only the last 5 active refresh tokens per user
    const activeTokens = await this.prisma.refreshToken.findMany({
      where: { 
        userId,
        revoked: false,
        expires_at: { gt: new Date() },
      },
      orderBy: { created_at: 'desc' },
      skip: 5,
    });

    if (activeTokens.length > 0) {
      await this.prisma.refreshToken.updateMany({
        where: {
          id: {
            in: activeTokens.map(token => token.id),
          },
        },
        data: { revoked: true },
      });
    }
  }

  private async handleFailedLogin(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) return;

    const attempts = (user.loginAttempts || 0) + 1;
    const updateData: any = { loginAttempts: attempts };

    if (attempts >= this.MAX_LOGIN_ATTEMPTS) {
      updateData.lockedUntil = new Date(Date.now() + this.LOCK_TIME);
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
    });
  }

  private async resetLoginAttempts(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        loginAttempts: 0,
        lockedUntil: null,
      },
    });
  }

  private excludePassword(user: any) {
    const { password_hash, refreshTokens, ...result } = user; // Fixed: was passwordHash and refreshToken
    return result;
  }
}