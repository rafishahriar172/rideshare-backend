/* eslint-disable prettier/prettier */
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateProfileDto } from './dto';

@Injectable()
export class UserService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
  ) {}

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
        profile_image: true,
        phone: true,
        date_of_birth: true,
        address_line: true,
        city: true,
        country: true,
        license_number: true,
        rating: true,
        total_ratings: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
    ipAddress?: string,
  ) {
    const existingUser = await this.findById(userId);

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.first_name !== undefined && { first_name: dto.first_name }),
        ...(dto.last_name !== undefined && { last_name: dto.last_name }),
        ...(dto.profile_image !== undefined && {
          profileImage: dto.profile_image,
        }),
      },
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
        profile_image: true,
        is_verified: true,
        is_active: true,
        lastLoginAt: true,
        created_at: true,
        updated_at: true,
      },
    });

    // Log profile update
    await this.auditService.log({
      userId,
      action: 'PROFILE_UPDATED',
      entity: 'User',
      entityId: userId,
      oldValues: existingUser,
      newValues: updatedUser,
      ipAddress,
    });

    return updatedUser;
  }

  // async getUserSessions(userId: string) {
  //   return this.prisma.userSession.findMany({
  //     where: { userId },
  //     orderBy: { createdAt: 'desc' },
  //     take: 10,
  //   });
  // }

  // async revokeSession(userId: string, sessionId: string, ipAddress?: string) {
  //   const session = await this.prisma.userSession.findFirst({
  //     where: { id: sessionId, userId },
  //   });

  //   if (!session) {
  //     throw new NotFoundException('Session not found');
  //   }

  //   await this.prisma.userSession.update({
  //     where: { id: sessionId },
  //     data: { isActive: false },
  //   });

  //   // Log session revocation
  //   await this.auditService.log({
  //     userId,
  //     action: 'SESSION_REVOKED',
  //     entity: 'UserSession',
  //     entityId: sessionId,
  //     ipAddress,
  //   });

  //   return { message: 'Session revoked successfully' };
  // }

  // async deleteAccount(userId: string, ipAddress?: string) {
  //   const user = await this.findById(userId);

  //   // Soft delete by updating status
  //   await this.prisma.user.update({
  //     where: { id: userId },
  //     data: {
  //       status: 'INACTIVE',
  //       refreshToken: null,
  //     },
  //   });

  //   // Deactivate all sessions
  //   await this.prisma.userSession.updateMany({
  //     where: { userId },
  //     data: { isActive: false },
  //   });

  //   // Log account deletion
  //   await this.auditService.log({
  //     userId,
  //     action: 'ACCOUNT_DELETED',
  //     entity: 'User',
  //     entityId: userId,
  //     oldValues: user,
  //     ipAddress,
  //   });

  //   return { message: 'Account deleted successfully' };
  // }
}
