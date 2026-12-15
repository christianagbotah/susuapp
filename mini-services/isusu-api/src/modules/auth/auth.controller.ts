import {MfaBeginDto,MfaConfirmDto} from './dto/mfa.dto';
import {AdminPreferenceDto} from './dto/admin-preference.dto';
import { Body, Controller, ForbiddenException, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {boundSubscriptionStatus} from '../../common/guards/subscription-rehearsal-reader';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../../data/types';
import { AuthResult } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login') @Header('Cache-Control','no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with phone + PIN, returns JWT' })
  async login(@Body() dto: LoginDto): Promise<AuthResult> {
    return this.authService.login(dto);
  }

  @Post('logout') @Header('Cache-Control','no-store')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({summary:'Revoke the current authenticated session'})
  logout(@CurrentUser() user:JwtPayload) {return this.authService.logout(user);}

  @Get('subscription-status') @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  subscriptionStatus(@CurrentUser() user:JwtPayload){
    if(user.role!=='admin')throw new ForbiddenException('Administrator required');
    return boundSubscriptionStatus();
  }

  @Get('mfa/status') @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  mfaStatus(@CurrentUser() user:JwtPayload){return this.authService.mfaStatus(user);}
  @Post('mfa/begin') @HttpCode(200) @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  mfaBegin(@CurrentUser() user:JwtPayload,@Body() dto:MfaBeginDto){return this.authService.mfaBegin(user,dto);}
  @Post('mfa/confirm') @HttpCode(200) @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  mfaConfirm(@CurrentUser() user:JwtPayload,@Body() dto:MfaConfirmDto){return this.authService.mfaConfirm(user,dto);}

  @Get('sessions') @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  sessions(@CurrentUser() user:JwtPayload){return this.authService.sessions(user);}

  @Post('sessions/:id/revoke') @HttpCode(200) @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  revokeSession(@CurrentUser() user:JwtPayload,@Param('id',new ParseUUIDPipe({version:'4'})) id:string){return this.authService.revokeOtherSession(user,id);}

  @Post('sessions/revoke-others') @HttpCode(200) @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  revokeOtherSessions(@CurrentUser() user:JwtPayload){return this.authService.revokeOtherSessions(user);}


  @Get('admin-preferences') @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  adminPreferences(@CurrentUser() user:JwtPayload){return this.authService.adminPreferences(user);}
  @Post('admin-preferences') @HttpCode(200) @Header('Cache-Control','no-store') @UseGuards(JwtAuthGuard)
  saveAdminPreferences(@CurrentUser() user:JwtPayload,@Body() dto:AdminPreferenceDto){return this.authService.saveAdminPreferences(user,dto);}

  @Get('me') @Header('Cache-Control','no-store')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user profile' })
  async me(@CurrentUser() user: JwtPayload) {
    return this.authService.profile(user.sub);
  }
}
