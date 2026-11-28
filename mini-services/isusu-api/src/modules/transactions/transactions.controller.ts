import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import { AuditService } from '../../data/audit.service';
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
    private readonly audit: AuditService,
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
    const recipient = await this.store.findUserByPhone(
      dto.recipientPhone.startsWith('0') ? dto.recipientPhone : `0${dto.recipientPhone.replace(/\D/g, '')}`,
    );

    const txn = await this.store.debit(user.sub, dto.amount, {
      type: 'transfer',
      description: `Transfer to ${recipient?.name ?? dto.recipientPhone}${dto.note ? ` - ${dto.note}` : ''}`,
      reference: this.store.generateReference(),
      category: 'Transfer',
      counterpartName: dto.recipientPhone,
    });

    if (recipient) {
      await this.store.credit(recipient.id, dto.amount, {
        type: 'deposit',
        description: `Transfer from ${user.name}`,
        reference: txn.reference,
        category: 'Transfer',
        counterpartName: user.name,
      });
      await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'txn.transfer', 'user', recipient.id, {
        amount: dto.amount, reference: txn.reference,
      });
    }

    return {
      transaction: txn,
      recipient: recipient ? this.store.sanitizeUser(recipient) : { phone: dto.recipientPhone, registered: false },
    };
  }
}
