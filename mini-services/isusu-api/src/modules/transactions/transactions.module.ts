import { Module } from '@nestjs/common';
import {TransferCorrectionController} from './transfer-correction.controller';
import { TransactionsController } from './transactions.controller';

@Module({
  controllers: [TransactionsController,TransferCorrectionController],
})
export class TransactionsModule {}
