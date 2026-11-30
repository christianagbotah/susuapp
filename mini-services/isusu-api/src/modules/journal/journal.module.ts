import { Module } from '@nestjs/common';
import {AccountCatalogController} from './account-catalog.controller';
import { JournalController } from './journal.controller';

@Module({
  controllers: [JournalController,AccountCatalogController],
})
export class JournalModule {}
