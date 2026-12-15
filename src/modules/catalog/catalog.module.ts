import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DocumentsModule } from '../documents/documents.module';
import { PricingModule } from '../pricing/pricing.module';
import { StorefrontCatalogController } from './storefront-catalog.controller';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { TaxonomyController } from './taxonomy.controller';
import { TaxonomyService } from './taxonomy.service';

@Module({
  imports: [AuditModule, DocumentsModule, PricingModule],
  controllers: [TaxonomyController, StorefrontCatalogController],
  providers: [TaxonomyService, StorefrontCatalogService],
  exports: [TaxonomyService, StorefrontCatalogService],
})
export class CatalogModule {}
