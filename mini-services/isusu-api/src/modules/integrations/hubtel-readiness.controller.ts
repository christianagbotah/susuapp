import {Controller,Get,Header,UseGuards} from '@nestjs/common';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {hubtelReadiness,protectedSlotPresent} from './hubtel-readiness';
@Controller('integrations/hubtel') @UseGuards(JwtAuthGuard,RolesGuard)
export class HubtelReadinessController {
 @Get('readiness') @Header('Cache-Control','no-store') @Roles('admin')
 readiness(){return hubtelReadiness(slot=>protectedSlotPresent(process.env.CREDENTIALS_DIRECTORY,slot));}
}
