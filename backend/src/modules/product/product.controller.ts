import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Locale } from '../../common/i18n';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UserId } from '../../common/auth/current-user';
import { OnboardedGuard } from '../../common/auth/onboarded.guard';
import { Roles, RolesGuard } from '../../common/auth/roles.guard';
import { Lang } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { MarketService } from '../market/market.service';
import { createProductSchema, ProductService, toProductDto, updateProductSchema } from './product.service';

@ApiTags('product')
@ApiBearerAuth()
@UseGuards(AuthGuard, RolesGuard, OnboardedGuard)
@Roles('user')
@Controller('products')
export class ProductController {
  constructor(
    private readonly products: ProductService,
    private readonly market: MarketService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a product; only `name` is required' })
  @ApiBody({ schema: jsonSchemaOf(createProductSchema) })
  async create(@UserId() userId: string, @Lang() locale: Locale, @Body() body: unknown) {
    const product = await this.products.create(userId, parseInput(createProductSchema, body), locale);
    // Not awaited: the product is looked up on the web while the user is still typing a first message.
    void this.market.prefetch(product.id);
    return product;
  }

  @Get(':id')
  async get(@UserId() userId: string, @Param('id') id: string) {
    return toProductDto(await this.products.getOwned(userId, id));
  }

  @Patch(':id')
  @ApiBody({ schema: jsonSchemaOf(updateProductSchema) })
  async update(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(userId, id);
    return toProductDto(await this.products.update(product, parseInput(updateProductSchema, body)));
  }
}
