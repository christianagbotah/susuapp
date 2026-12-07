import { Module } from '@nestjs/common';
import {IndividualSavingsController} from './individual-savings.controller';
import { WalletsController } from './wallets.controller';

@Module({
  controllers: [WalletsController,IndividualSavingsController],
})
export class WalletsModule {}
