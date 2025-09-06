/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unused-vars */
import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
  Get,
  Delete,
  Query,
  Res,
  Headers,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import { 
  ApiTags, 
  ApiOperation, 
  ApiResponse, 
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { GetUser } from '../common/decorators/get-user.decorator';
import {
  LoginDto,
  RegisterDto,
  RefreshTokenDto,
  GoogleAuthDto,
  ChangePasswordDto,
} from './dto';
import { AuthResponse } from './auth/auth.type';

interface AuthenticatedRequest extends Request {
  authMetadata?: {
    timestamp: number;
    ip: string;
    userAgent: string;
  };
  needsRefresh?: boolean;
  tokenInfo?: any;
  invalidToken?: boolean;
}

@ApiTags('Authentication')
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user' })
  @ApiResponse({
    status: 201,
    description: 'User successfully registered',
    type: AuthResponse,
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  @ApiBody({ type: RegisterDto })
  async registerborrower(
    @Body() dto: RegisterDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    // Use middleware-processed IP and metadata
    const ipAddress = req.authMetadata?.ip || req.ip;
    const userAgent = req.authMetadata?.userAgent;
    
    const result = await this.authService.registerRenterBorrower(dto, ipAddress);
    
    // Set refresh token as httpOnly cookie if provided
    if (result.refreshToken) {
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });
    }
    
    return result;
  }

  @Post('registerdriver')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new driver' })
  @ApiResponse({
    status: 201,
    description: 'Driver successfully registered',
    type: AuthResponse,
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  @ApiBody({ type: RegisterDto })
  async registerdriver(
    @Body() dto: RegisterDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    const userAgent = req.authMetadata?.userAgent;
    
    const result = await this.authService.registerDriver(dto, ipAddress);
    
    // Set refresh token as httpOnly cookie if provided
    if (result.refreshToken) {
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });
    }
    
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login user' })
  @ApiResponse({
    status: 200,
    description: 'User successfully logged in',
    type: AuthResponse,
  })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 403, description: 'Account locked or not active' })
  @ApiBody({ type: LoginDto })
  async login(
    @Body() dto: LoginDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    // Use enhanced metadata from middleware
    const ipAddress = req.authMetadata?.ip || req.ip;
    const userAgent = req.authMetadata?.userAgent || req.get('user-agent');
    
    const result = await this.authService.login(dto, ipAddress, userAgent);
    
    // Set refresh token as secure httpOnly cookie
    if (result.refreshToken) {
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });
    }
    
    return result;
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Handle Google OAuth data from frontend' })
  @ApiResponse({ 
    status: 200, 
    description: 'Google authentication successful',
    type: AuthResponse,
  })
  @ApiResponse({ status: 403, description: 'Account is not active' })
  @ApiBody({ type: GoogleAuthDto })
  async googleAuth(
    @Body() googleAuthDto: GoogleAuthDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    
    const result = await this.authService.googleAuth(googleAuthDto, ipAddress);
    
    // Set refresh token cookie for Google auth too
    if (result.refreshToken) {
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }
    
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiResponse({
    status: 200,
    description: 'Token successfully refreshed',
    type: AuthResponse,
  })
  @ApiResponse({ status: 401, description: 'Invalid refresh token' })
  @ApiBody({ type: RefreshTokenDto, required: false })
  async refreshTokens(
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    
    // Use refresh token from cookie if not in body (more secure)
    const refreshToken = dto?.refreshToken || req.cookies?.refreshToken;
    
    if (!refreshToken) {
      throw new Error('Refresh token not provided');
    }
    
    const refreshDto = { refreshToken };
    const result = await this.authService.refreshTokens(refreshDto, ipAddress);
    
    // Update refresh token cookie
    if (result.refreshToken) {
      res.cookie('refreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    }
    
    return result;
  }

  @Delete('logout')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout user' })
  @ApiResponse({ status: 204, description: 'User successfully logged out' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async logout(
    @GetUser('id') userId: string,
    @Body() body: { refreshToken?: string },
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    
    // Get refresh token from cookie or body
    const refreshToken = body.refreshToken || req.cookies?.refreshToken;
    
    await this.authService.logout(userId, refreshToken, ipAddress);
    
    // Clear refresh token cookie
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });
  }

  @Post('change-password')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change user password' })
  @ApiResponse({ status: 204, description: 'Password successfully changed' })
  @ApiResponse({ status: 400, description: 'User not found or password not set' })
  @ApiResponse({ status: 401, description: 'Current password is incorrect or unauthorized' })
  @ApiBody({ type: ChangePasswordDto })
  async changePassword(
    @GetUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    return this.authService.changePassword(userId, dto, ipAddress);
  }

  @Get('profile')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'User profile retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiHeader({
    name: 'X-Auth-Refresh',
    description: 'Indicates if token needs refresh',
    required: false,
  })
  async getProfile(
    @GetUser() user: any,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Check if middleware flagged token for refresh
    if (req.needsRefresh) {
      res.setHeader('X-Auth-Refresh', 'true');
      
      // Optionally trigger automatic refresh
      try {
        const refreshToken = req.cookies?.refreshToken;
        if (refreshToken) {
          const newTokens = await this.authService.refreshTokens(
            { refreshToken }, 
            req.authMetadata?.ip || req.ip
          );
          
          // Update cookie with new refresh token
          if (newTokens.refreshToken) {
            res.cookie('refreshToken', newTokens.refreshToken, {
              httpOnly: true,
              secure: process.env.NODE_ENV === 'production',
              sameSite: 'strict',
              maxAge: 7 * 24 * 60 * 60 * 1000,
            });
          }
          
          // Send new access token in header
          res.setHeader('X-New-Access-Token', newTokens.accessToken);
        }
      } catch (error) {
        // If refresh fails, let client handle it
        console.log('Auto-refresh failed:', error.message);
      }
    }
    
    return { user };
  }

  @Get('confirm-email')
  @ApiOperation({ summary: 'Confirm user email' })
  @ApiResponse({ status: 200, description: 'Email confirmed successfully' })
  @ApiResponse({ status: 400, description: 'User not found or email already confirmed' })
  async confirmEmail(@Query('token') token: string): Promise<{ message: string }> {
    await this.authService.confirmEmail(token);
    return { message: 'Email confirmed successfully' };
  }

  @Delete('logout-all')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Logout from all devices' })
  @ApiResponse({ status: 204, description: 'Successfully logged out from all devices' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async logoutAll(
    @GetUser('id') userId: string,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const ipAddress = req.authMetadata?.ip || req.ip;
    
    await this.authService.logout(userId, undefined, ipAddress);
    
    // Clear refresh token cookie on logout all
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });
  }

  // New endpoint to check auth status (leverages middleware)
  @Get('status')
  @ApiOperation({ summary: 'Check authentication status' })
  @ApiResponse({ status: 200, description: 'Authentication status' })
  async checkAuthStatus(
    @Req() req: AuthenticatedRequest,
    @Headers('authorization') authHeader?: string,
  ) {
    return {
      hasToken: !!authHeader,
      needsRefresh: req.needsRefresh || false,
      tokenValid: !req.invalidToken,
      metadata: req.authMetadata,
    };
  }
  
  @Get('test-email')
  @ApiOperation({ summary: 'Test email service configuration' })
  @ApiResponse({ status: 200, description: 'Email service is working' })
  @ApiResponse({ status: 500, description: 'Email service test failed' })
  async testEmailService() {
    const success = await this.authService.testEmailService();
    if (success) {
      return { message: 'Email service is working correctly' };
    }
    throw new Error('Email service test failed');
  }
  // Health check endpoint that bypasses auth but uses middleware logging
  @Get('health')
  @ApiOperation({ summary: 'Auth service health check' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  async healthCheck(@Req() req: AuthenticatedRequest) {
    return {
      status: 'healthy',
      timestamp: req.authMetadata?.timestamp || Date.now(),
      service: 'auth',
    };
  }
}