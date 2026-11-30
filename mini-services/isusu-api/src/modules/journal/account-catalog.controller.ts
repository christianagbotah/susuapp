import {Controller,Get,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {accountCatalog,catalogVersion} from './account-catalog';
@Controller('accounting/catalog') @UseGuards(JwtAuthGuard,RolesGuard)
export class AccountCatalogController {
 @Get() @Roles('admin','accountant','compliance_officer')
 list(){return {version:catalogVersion,status:'proposed_not_approved',authorization:'not_authorized',accounts:accountCatalog,limitations:['No opening balances, bank/provider subaccounts or posting authority.','Account names and codes require independent commercial accounting acceptance. Legacy names are references only; historical journals are not rewritten.','Member savings and wallet balances are liabilities, not revenue.']};}
}
