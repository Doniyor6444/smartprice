import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { parseInput } from '../../common/zod';
import { OrganizationService } from '../organization/organization.service';
import { RegistryService } from '../organization/registry.service';
import { AdminService, organizationQuerySchema } from './admin.service';

const decisionSchema = z.object({ decision: z.enum(['confirm', 'reject']), note: z.string().trim().min(1).max(500).optional() });

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AdminOrganizationsController {
  constructor(
    private readonly admin: AdminService,
    private readonly organizations: OrganizationService,
    private readonly registry: RegistryService,
  ) {}

  @Get('organizations')
  @ApiOperation({ summary: 'Legal entities, newest first. Filters: monopolyStatus, q (name or STIR); page, pageSize' })
  list(@Query() query: unknown) {
    return this.admin.listOrganizations(parseInput(organizationQuerySchema, query));
  }

  @Post('organizations/:id/monopoly')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm or reject the organization as a monopolist; the decision can be reversed later' })
  async decide(@UserId() adminId: string, @Param('id') id: string, @Body() body: unknown) {
    const { decision, note } = parseInput(decisionSchema, body);
    await this.organizations.decide(id, adminId, decision, note);
    return this.admin.organization(id);
  }

  @Get('dominant-entities')
  @ApiOperation({ summary: 'The registry of dominant entities that STIRs are checked against (mock data)' })
  async dominantEntities() {
    return { items: await this.registry.list() };
  }
}
