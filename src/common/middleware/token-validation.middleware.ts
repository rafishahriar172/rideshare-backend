/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class TokenValidationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const token = this.extractToken(req);
    
    if (token) {
      try {
        // Simple JWT decode without verification (just to read payload)
        const parts = token.split('.');
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
          
          // Check if token is about to expire (refresh proactively)
          if (payload.exp && (payload.exp - Date.now() / 1000) < 300) { // 5 minutes
            req['needsRefresh'] = true;
          }
          
          req['tokenInfo'] = payload;
        }
      } catch (error) {
        // Invalid token - let guards handle it
        req['invalidToken'] = true;
      }
    }
    
    next();
  }

  private extractToken(req: Request): string | null {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }
    return null;
  }
}