import { Body, Controller, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { parseInput } from '../../common/zod';
import { OrganizationService, onboardingSchema, updateOrganizationSchema } from './organization.service';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
@UseGuards(AuthGuard, RolesGuard)
@Roles('user')
export class MeController {
  constructor(private readonly organizations: OrganizationService) {}

  @Post('onboarding')
  @HttpCode(200)
  @ApiOperation({ summary: 'Choose the account type once: entrepreneur, or legal entity with its name and STIR' })
  async onboarding(@UserId() userId: string, @Body() body: unknown) {
    return { user: await this.organizations.onboard(userId, parseInput(onboardingSchema, body)) };
  }

  @Patch('organization')
  @ApiOperation({ summary: "Change the organization's name, region or activity (the STIR cannot be changed)" })
  async updateOrganization(@UserId() userId: string, @Body() body: unknown) {
    return this.organizations.update(userId, parseInput(updateOrganizationSchema, body));
  }
}
