import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { ThrottleClientSession } from '../common/client-throttler.guard';
import { ClientAuthService } from './client-auth.service';
import { readClientToken } from './client-token-cookie';

export interface ClientSession {
  id: string;
  name: string;
}

type ClientRequest = Request & { clientSession?: ClientSession };

/** Lets a request through only with the session of an active client account. */
@Injectable()
export class ClientSessionGuard implements CanActivate {
  constructor(private readonly clientAuth: ClientAuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ClientRequest>();
    request.clientSession = await this.clientAuth.resolveSession(
      readClientToken(request.headers),
    );
    return true;
  }
}

/** A route for signed-in clients. Staff tokens do not open it. */
export const ClientRoute = () =>
  applyDecorators(
    Public(),
    ThrottleClientSession(),
    UseGuards(ClientSessionGuard),
  );

export const CurrentClient = createParamDecorator(
  (_: unknown, context: ExecutionContext): ClientSession | undefined =>
    context.switchToHttp().getRequest<ClientRequest>().clientSession,
);
