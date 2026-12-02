import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuthGuard } from '../../common/auth/auth.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { parseInput } from '../../common/zod';
import { AdminService, userQuerySchema } from './admin.service';

const blockSchema = z.object({ blocked: z.boolean() });

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/users')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AdminUsersController {
  constructor(private readonly admin: AdminService) {}

  @Get()
  @ApiOperation({ summary: 'Users, newest first. Filters: role, accountType, q (email or name); page, pageSize (max 100)' })
  list(@Query() query: unknown) {
    return this.admin.listUsers(parseInput(userQuerySchema, query));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Block or unblock a seller. Blocking signs them out everywhere at once' })
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.setBlocked(id, parseInput(blockSchema, body).blocked);
  }
}
