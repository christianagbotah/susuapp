import { Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';
import { AuditService } from '../../data/audit.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ContributeDto } from './dto/contribute.dto';

@ApiTags('Susu')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('susu')
export class SusuController {
  constructor(
    private readonly store: DataStoreService,
    private readonly audit: AuditService,
  ) {}

  @Get('groups')
  @ApiOperation({ summary: 'List susu groups of the authenticated user' })
  groups() {
    return this.store.listGroups();
  }

  @Get('contributions')
  @ApiOperation({ summary: 'List my susu contributions' })
  contributions(@CurrentUser('sub') userId: string) {
    return this.store.listContributionsFor(userId);
  }

  @Post('contribute')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Make a susu contribution from the main wallet' })
  async contribute(@CurrentUser() user: { sub: string; name: string; role: string }, @Body() dto: ContributeDto) {
    const group = await this.store.findGroup(dto.groupId);
    if (!group) throw new NotFoundException('Susu group not found');

    const txn = await this.store.debit(user.sub, dto.amount, {
      type: 'susu_contribution',
      description: `Contribution to ${group.name}`,
      reference: this.store.generateReference(),
      category: 'Susu',
    });

    const contribution = await this.store.addContribution({
      id: this.store.nextId('sc'),
      groupId: group.id,
      groupName: group.name,
      memberId: user.sub,
      memberName: user.name,
      amount: dto.amount,
      date: new Date().toISOString(),
      status: 'paid' as const,
      collectedByName: dto.collectedBy === 'agent' ? 'Agent Collection' : 'Self Payment',
      round: group.currentRound,
    });

    await this.audit.log({ id: user.sub, name: user.name, role: user.role }, 'susu.contribute', 'susu_group', group.id, {
      amount: dto.amount, round: group.currentRound, reference: txn.reference,
    });

    return { contribution, transaction: txn, group };
  }
}
