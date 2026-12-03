import { Global, Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { IpLimiter } from '../../common/auth/ip-limit';
import { RolesGuard } from '../../common/auth/roles.guard';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FakeIdentityProvider } from './identity/fake.provider';
import { GoogleIdentityProvider } from './identity/google.provider';
import { IDENTITY_PROVIDER, IdentityProvider } from './identity/types';
import { TokenService } from './token.service';

/** Sign-in, tokens and the guards every protected route uses. Global so any controller can apply the guards. */
@Global()
@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: IDENTITY_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): IdentityProvider => (config.AUTH_IDENTITY === 'fake' ? new FakeIdentityProvider() : new GoogleIdentityProvider(config)),
    },
    TokenService,
    AuthService,
    AuthGuard,
    RolesGuard,
    OnboardedGuard,
    IpLimiter,
  ],
  exports: [TokenService, AuthService, AuthGuard, RolesGuard, OnboardedGuard, IpLimiter],
})
export class AuthModule {}
