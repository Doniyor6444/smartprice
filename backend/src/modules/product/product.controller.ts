import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Locale } from '../../common/i18n';
import { Lang, SessionGuard, SessionId } from '../../common/request-context';
import { jsonSchemaOf, parseInput } from '../../common/zod';
import { createProductSchema, ProductService, toProductDto, updateProductSchema } from './product.service';

@ApiTags('product')
@ApiHeader({ name: 'X-Session-Id', required: true })
@UseGuards(SessionGuard)
@Controller('products')
export class ProductController {
  constructor(private readonly products: ProductService) {}

  @Post()
  @ApiOperation({ summary: 'Create a product; only `name` is required' })
  @ApiBody({ schema: jsonSchemaOf(createProductSchema) })
  create(@SessionId() sessionId: string, @Lang() locale: Locale, @Body() body: unknown) {
    return this.products.create(sessionId, parseInput(createProductSchema, body), locale);
  }

  @Get(':id')
  async get(@SessionId() sessionId: string, @Param('id') id: string) {
    return toProductDto(await this.products.getOwned(sessionId, id));
  }

  @Patch(':id')
  @ApiBody({ schema: jsonSchemaOf(updateProductSchema) })
  async update(@SessionId() sessionId: string, @Param('id') id: string, @Body() body: unknown) {
    const product = await this.products.getOwned(sessionId, id);
    return toProductDto(await this.products.update(product, parseInput(updateProductSchema, body)));
  }
}
