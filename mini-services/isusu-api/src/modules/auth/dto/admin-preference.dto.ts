import {IsIn,IsInt,Max,Min} from 'class-validator';
export class AdminPreferenceDto {
 @IsInt() @Min(0) @Max(2147483646) revision:number;
 @IsIn(['on','off']) loanAlerts:'on'|'off';
 @IsIn(['on','off']) agentAlerts:'on'|'off';
 @IsIn(['on','off']) systemUpdates:'on'|'off';
}
