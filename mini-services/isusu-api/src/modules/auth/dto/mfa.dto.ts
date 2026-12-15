import {IsString,Matches,IsUUID} from 'class-validator';
export class MfaBeginDto {
 @IsString() @Matches(/^\d{6}$/)
 pin:string;
}
export class MfaConfirmDto extends MfaBeginDto {
 @IsUUID('4')
 enrollmentId:string;
 @IsString() @Matches(/^\d{6}$/)
 code:string;
}
