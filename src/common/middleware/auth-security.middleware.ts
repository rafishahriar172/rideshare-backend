/* eslint-disable prettier/prettier */
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class AuthSecurityMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    // Log authentication attempts with IP tracking
    //console.log(`Auth attempt: ${req.method} ${req.path} from ${req.ip}`);

    // Add security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');

    // Rate limiting metadata
    req['authMetadata'] = {
      timestamp: Date.now(),
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    next();
  }
}
