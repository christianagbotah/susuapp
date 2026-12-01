import { Module } from '@nestjs/common';
import {AccountCatalogController} from './account-catalog.controller';
import {PeriodCloseController} from './period-close.controller';
import { JournalController } from './journal.controller';

@Module({
  controllers: [JournalController,AccountCatalogController,PeriodCloseController],
})
export class JournalModule {}
