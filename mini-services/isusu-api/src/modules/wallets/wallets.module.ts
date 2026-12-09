import { Module } from '@nestjs/common';
import {WithdrawalReviewController} from './withdrawal-review.controller';
import {IndividualSavingsController} from './individual-savings.controller';
import { WalletsController } from './wallets.controller';

@Module({
  controllers: [WalletsController,IndividualSavingsController,WithdrawalReviewController],
})
export class WalletsModule {}
