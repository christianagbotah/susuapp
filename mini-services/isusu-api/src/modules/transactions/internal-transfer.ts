import {MAX_P} from '../wallets/individual-savings';
export function normalizedRecipient(value:string){const phone=value.trim().replace(/[ -]/g,'');if(/^0[2-5][0-9]{8}$/.test(phone))return phone;if(/^(?:\+?233)[2-5][0-9]{8}$/.test(phone))return '0'+phone.slice(-9);throw Error('Invalid Ghana phone');}
export function transferMovement(senderBeforeP:number,recipientBeforeP:number,amountP:number){if(![senderBeforeP,recipientBeforeP,amountP].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_P)||amountP<100||senderBeforeP<amountP||recipientBeforeP>MAX_P-amountP)throw Error('Insufficient balance or invalid amount');return {senderBeforeP,recipientBeforeP,amountP,senderAfterP:senderBeforeP-amountP,recipientAfterP:recipientBeforeP+amountP};}

/** Compare an explicitly supplied recipient name without disclosing account-directory data. */
export function recipientNameMatches(expected:unknown,recorded:unknown){
 const canonical=(v:unknown)=>{if(typeof v!=='string'||v.length>120||/[\p{Cc}\p{Cf}]/u.test(v))return null;const n=v.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();return n.length>=2&&n.length<=120?n:null;};
 const a=canonical(expected),b=canonical(recorded);return a!==null&&b!==null&&a===b;
}
