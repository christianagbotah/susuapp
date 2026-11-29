import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import { prisma } from '../../data/persistence';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TransferDto } from './dto/transfer.dto';

@ApiTags('Transactions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly store: DataStoreService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List transactions of the authenticated user' })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  list(
    @CurrentUser('sub') userId: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.store.listTransactions(userId, type, limit ? parseInt(limit, 10) : 50);
  }

  @Post('transfer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Transfer funds from the main wallet to a recipient phone' })
  async transfer(@CurrentUser() user: { sub: string; name: string; role: string }, @Body() dto: TransferDto) {
    const digits = dto.recipientPhone.replace(/\D/g, '');
    const phone = digits.startsWith('233') ? '0' + digits.slice(3) : digits.length === 9 ? '0' + digits : digits;
    const recipient = await this.store.findUserByPhone(phone);
    if (!recipient || recipient.id === user.sub) throw new BadRequestException('Choose a different registered recipient');
    const reference = this.store.generateReference();
    const txn = await prisma.$transaction(async tx => {
      const debit = await this.store.debit(user.sub, dto.amount, {
        type: 'transfer', description: `Transfer to ${recipient.name}`,
        reference, category: 'Transfer', counterpartName: recipient.phone,
      }, tx);
      await this.store.credit(recipient.id, dto.amount, {
        type: 'deposit', description: `Transfer from ${user.name}`,
        reference: reference + '-C', category: 'Transfer', counterpartName: user.name,
      }, 'deposit', tx);
      await tx.auditLog.create({ data: {
        actorId: user.sub, actorName: user.name, actorRole: user.role,
        action: 'txn.transfer', entityType: 'user', entityId: recipient.id,
        detail: JSON.stringify({ amount: dto.amount, reference }),
      } });
      return debit;
    });
    return { transaction: txn, recipient: { name: recipient.name, phone: recipient.phone, registered: true } };
  }
}
