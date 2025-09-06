/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
@Injectable()
export class AuthPreprocessingMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    // Extract and normalize tokens from different sources
    const authHeader = req.headers.authorization;
    const cookieToken = req.cookies?.token;
    const queryToken = req.query?.token;
    
    // Standardize token location for your strategies
    if (!authHeader && (cookieToken || queryToken)) {
      req.headers.authorization = `Bearer ${cookieToken || queryToken}`;
    }
    
    next();
  }
}
