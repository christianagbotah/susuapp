import { Controller, Get, Header, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {Prisma} from '@prisma/client';
import {prisma} from '../../data/persistence';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {recordedWalletSnapshot} from './recorded-wallet-snapshot';
import { DataStoreService } from '../../data/data-store.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Wallets')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wallets')
export class WalletsController {
  constructor(private readonly store: DataStoreService) {}

  @Get('recorded-snapshot') @Header('Cache-Control','no-store') @UseGuards(RolesGuard) @Roles('customer')
  async snapshot(@CurrentUser('sub') owner:string){
    try{return await prisma.$transaction(async tx=>{const asOf=new Date();const wallets=await tx.wallet.findMany({where:{userId:owner},orderBy:[{isDefault:'desc'},{id:'asc'}],take:21,select:{id:true,userId:true,type:true,status:true,currency:true,balanceP:true,isDefault:true}});const activity=await tx.txn.findMany({where:{userId:owner,type:{in:['deposit','withdrawal']},date:{lte:asOf}},orderBy:[{date:'desc'},{id:'desc'}],take:11,select:{id:true,userId:true,type:true,currency:true,amountP:true,balanceAfterP:true,status:true,date:true,reference:true,description:true}});return recordedWalletSnapshot(owner,asOf,wallets,activity);},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:1000,timeout:10000});}catch{throw new ServiceUnavailableException('Recorded wallet snapshot unavailable');}
  }
  @Get()
  @ApiOperation({ summary: 'List wallets of the authenticated user' })
  list(@CurrentUser('sub') userId: string) {
    return this.store.getWallets(userId);
  }
}
