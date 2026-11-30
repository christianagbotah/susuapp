import {Controller,Get,Header,UseGuards} from '@nestjs/common';
import {lstatSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {JwtAuthGuard} from '../../common/guards/jwt-auth.guard';
import {RolesGuard} from '../../common/guards/roles.guard';
import {Roles} from '../../common/decorators/roles.decorator';
import {hubtelReadiness,Slot} from './hubtel-readiness';
/** Only metadata from systemd's per-service credential directory is inspected. */
function provisioned(slot:Slot){
 const dir=process.env.CREDENTIALS_DIRECTORY;
 if(!dir||!isAbsolute(dir))return false;
 try{const stat=lstatSync(join(dir,slot));return stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=4096&&(stat.mode&0o077)===0;}catch{return false;}
}
@Controller('integrations/hubtel') @UseGuards(JwtAuthGuard,RolesGuard)
export class HubtelReadinessController {
 @Get('readiness') @Header('Cache-Control','no-store') @Roles('admin')
 readiness(){return hubtelReadiness(provisioned);}
}
