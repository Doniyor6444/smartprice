import { Module } from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { AdminOrganizationsController } from './admin-organizations.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminService } from './admin.service';

/** Everything under /admin: its own sign-in and the routes only administrators may call. */
@Module({
  controllers: [AdminAuthController, AdminUsersController, AdminOrganizationsController],
  providers: [AdminBootstrapService, AdminService],
  exports: [AdminBootstrapService],
})
export class AdminModule {}
